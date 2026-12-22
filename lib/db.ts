import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { postgresConfig } from "./postgres-config.ts";
import type { Campaign, CampaignImpact, Need, Update, Expense, Receipt, Role, VolunteerShift, VolunteerBooking, GoodsDelivery } from "./domain.ts";
import { validDay } from "./assist.ts";
import { canCheckIn, vnToday } from "./domain.ts";

let connection: DatabaseSync | undefined;
const campaignFields = `c.*, COALESCE((SELECT SUM(amount) FROM receipts WHERE slug=c.slug
  AND kind='cash' AND status='confirmed'),0) AS received,
  COALESCE((SELECT SUM(amount) FROM expenses WHERE slug=c.slug),0) AS spent`;
const pointFields = "p.name AS point_name,p.address AS point_address,p.hours AS point_hours,p.map_enabled AS point_map,p.revision AS point_revision";
const receiptFields = `r.code,r.slug,r.kind,r.amount,r.status,r.actual,r.needId,n.name AS needName,n.unit,n.handoff,r.handoff_revision,${pointFields}`;

function sqlite() {
  if (process.env.VERCEL==="1") throw new Error("DATABASE_URL is required on Vercel.");
  if (connection) return connection;
  const path = process.env.DATABASE_FILE || resolve(".data/gopsuc.sqlite");
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS campaigns(
      slug TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL,
      location TEXT NOT NULL, cover TEXT NOT NULL, goal INTEGER NOT NULL CHECK(goal>0),
      status TEXT NOT NULL CHECK(status IN('draft','active','closed')), owner TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS needs(
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL REFERENCES campaigns(slug), name TEXT NOT NULL,
      unit TEXT NOT NULL, target INTEGER NOT NULL CHECK(target>0), handoff TEXT NOT NULL, topic TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS receipts(
      code TEXT PRIMARY KEY, slug TEXT NOT NULL REFERENCES campaigns(slug),
      kind TEXT NOT NULL CHECK(kind IN('cash','goods')), amount INTEGER NOT NULL CHECK(amount>0),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','confirmed','cancelled')),
      actual INTEGER, needId INTEGER REFERENCES needs(id), name TEXT, note TEXT,
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE UNIQUE INDEX IF NOT EXISTS receipts_demo_code ON receipts(code);
    CREATE INDEX IF NOT EXISTS receipts_campaign ON receipts(slug,kind,status);
    CREATE INDEX IF NOT EXISTS receipts_need ON receipts(needId,status);
    CREATE TABLE IF NOT EXISTS expenses(
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL REFERENCES campaigns(slug), title TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK(amount>0), evidence TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS expense_photos(
      expense_id INTEGER PRIMARY KEY REFERENCES expenses(id) ON DELETE CASCADE,
      image BLOB NOT NULL, sha256 TEXT NOT NULL CHECK(length(sha256)=64),
      is_public INTEGER NOT NULL DEFAULT 1 CHECK(is_public IN (0,1)));
    CREATE TABLE IF NOT EXISTS updates(
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL REFERENCES campaigns(slug), title TEXT NOT NULL,
      body TEXT NOT NULL, image TEXT NOT NULL DEFAULT '', created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS update_photos(
      updateId INTEGER PRIMARY KEY REFERENCES updates(id) ON DELETE CASCADE, image BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS volunteer_shifts(
      id INTEGER PRIMARY KEY, slug TEXT NOT NULL REFERENCES campaigns(slug), title TEXT NOT NULL,
      location TEXT NOT NULL, startsAt TEXT NOT NULL, capacity INTEGER NOT NULL CHECK(capacity > 0));
    CREATE TABLE IF NOT EXISTS volunteer_bookings(
      code TEXT PRIMARY KEY, shiftId INTEGER NOT NULL REFERENCES volunteer_shifts(id),
      status TEXT NOT NULL CHECK(status IN ('booked','cancelled')));
    CREATE INDEX IF NOT EXISTS volunteer_bookings_shift ON volunteer_bookings(shiftId,status);
    CREATE TABLE IF NOT EXISTS handoff_points(
      need_id INTEGER PRIMARY KEY REFERENCES needs(id), name TEXT NOT NULL, address TEXT NOT NULL, hours TEXT NOT NULL,
      map_enabled INTEGER NOT NULL DEFAULT 0 CHECK(map_enabled IN (0,1)), revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0));
    CREATE TABLE IF NOT EXISTS goods_deliveries(
      id INTEGER PRIMARY KEY, need_id INTEGER NOT NULL REFERENCES needs(id), quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100000),
      title TEXT NOT NULL, delivery_day TEXT NOT NULL, update_id INTEGER REFERENCES updates(id));
    CREATE INDEX IF NOT EXISTS goods_deliveries_need ON goods_deliveries(need_id,delivery_day DESC,id DESC);
    CREATE INDEX IF NOT EXISTS goods_deliveries_update ON goods_deliveries(update_id);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, role TEXT NOT NULL, until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS member_accounts(
      id TEXT PRIMARY KEY NOT NULL, username TEXT UNIQUE NOT NULL, display_name TEXT NOT NULL,
      area TEXT NOT NULL DEFAULT '', about TEXT NOT NULL DEFAULT '', password_hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS member_sessions(
      token_hash TEXT PRIMARY KEY NOT NULL, member_id TEXT NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS identities(
 member_id text PRIMARY KEY REFERENCES member_accounts(id) ON DELETE CASCADE,
 google_sub text UNIQUE, recovery_hash text UNIQUE);
CREATE TABLE IF NOT EXISTS creators(
 id text PRIMARY KEY, member_id text NOT NULL UNIQUE REFERENCES member_accounts(id) ON DELETE CASCADE,
 label text NOT NULL, bio text NOT NULL, proof text NOT NULL,
 state text NOT NULL CHECK(state IN ('pending','verified','declined')), feedback text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS proposals(
 slug text PRIMARY KEY, creator text NOT NULL REFERENCES creators(id),
 title text NOT NULL, description text NOT NULL, category text NOT NULL, location text NOT NULL,
 cover text NOT NULL, goal integer NOT NULL CHECK(goal>0), created bigint NOT NULL,
 state text NOT NULL CHECK(state IN ('pending','approved','declined')), feedback text NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS proposals_owner ON proposals(creator,created);
CREATE TABLE IF NOT EXISTS discussion(
 id text PRIMARY KEY, slug text NOT NULL REFERENCES campaigns(slug), member_id text NOT NULL REFERENCES member_accounts(id),
 parent text REFERENCES discussion(id), author text NOT NULL, body text NOT NULL,
 created bigint NOT NULL, hidden integer NOT NULL DEFAULT 0 CHECK(hidden IN (0,1)));
CREATE INDEX IF NOT EXISTS discussion_feed ON discussion(slug,created);
CREATE INDEX IF NOT EXISTS discussion_author ON discussion(member_id);
CREATE INDEX IF NOT EXISTS discussion_parent ON discussion(parent);
CREATE TABLE IF NOT EXISTS follows(
 member_id text NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
 slug text NOT NULL REFERENCES campaigns(slug), since bigint NOT NULL, PRIMARY KEY(member_id,slug));
CREATE INDEX IF NOT EXISTS follows_slug ON follows(slug);
CREATE TABLE IF NOT EXISTS notices(
 id text PRIMARY KEY, member_id text NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
 slug text, message text NOT NULL, created bigint NOT NULL, seen integer NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS notices_history ON notices(member_id,created DESC);
CREATE TABLE IF NOT EXISTS member_library(
  member_id text NOT NULL REFERENCES member_accounts(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('saved','gift','shift')),
  reference text NOT NULL CHECK(length(reference) BETWEEN 1 AND 128),
  added bigint NOT NULL,
  PRIMARY KEY(member_id,kind,reference)
);
CREATE INDEX IF NOT EXISTS member_library_time ON member_library(member_id,added DESC);
    CREATE INDEX IF NOT EXISTS member_sessions_member ON member_sessions(member_id);
    CREATE INDEX IF NOT EXISTS member_sessions_expiry ON member_sessions(expires_at);
    CREATE TABLE IF NOT EXISTS limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS request_replays(
      key_hash TEXT PRIMARY KEY CHECK(length(key_hash)=64), payload_hash TEXT NOT NULL CHECK(length(payload_hash)=64),
      reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 32));
    CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY);
  `);
  database.exec("BEGIN IMMEDIATE");
  try {
    if(database.prepare("INSERT OR IGNORE INTO metadata VALUES('pins-v1')").run().changes){
      database.exec("ALTER TABLE campaigns ADD COLUMN pin TEXT NOT NULL DEFAULT ''; ALTER TABLE campaigns ADD COLUMN pin_demo INTEGER NOT NULL DEFAULT 0; ALTER TABLE proposals ADD COLUMN pin TEXT NOT NULL DEFAULT '';");
    }
    if (database.prepare("INSERT OR IGNORE INTO metadata VALUES('seed-v1')").run().changes) seed(database);
    if (database.prepare("INSERT OR IGNORE INTO metadata VALUES('receipt-action-access-v1')").run().changes) {
      database.exec("ALTER TABLE receipts ADD COLUMN action_hash TEXT; ALTER TABLE volunteer_bookings ADD COLUMN action_hash TEXT;");
    }
    if (database.prepare("INSERT OR IGNORE INTO metadata VALUES('volunteer-demo-v1')").run().changes) {
      const start = new Date(Date.now()+7*24*3600_000);
      start.setUTCHours(2,0,0,0);
      database.prepare("INSERT INTO volunteer_shifts(slug,title,location,startsAt,capacity) SELECT slug,?,?,?,? FROM campaigns WHERE slug='lop-hoc-sau-mua'")
        .run("Đóng gói đồ dùng học tập","Điểm nhận demo A",start.toISOString(),8);
    }
    if (database.prepare("INSERT OR IGNORE INTO metadata VALUES('campaign-operations-v1')").run().changes) {
      database.exec("ALTER TABLE receipts ADD COLUMN handoff_revision INTEGER CHECK(handoff_revision>=0); ALTER TABLE volunteer_bookings ADD COLUMN checked_in_at TEXT CHECK(checked_in_at IS NULL OR status='booked');");
      database.exec(`INSERT INTO handoff_points(need_id,name,address,hours)
        SELECT n.id, substr(n.handoff,1,instr(n.handoff,' · ')-1), c.location || ' · địa điểm minh họa (không đến trực tiếp)', substr(n.handoff,instr(n.handoff,' · ')+3)
        FROM needs n JOIN campaigns c ON c.slug=n.slug
        WHERE (n.slug='lop-hoc-sau-mua' AND n.handoff='Điểm nhận demo A · Thứ bảy, 08:00–11:00')
           OR (n.slug='bep-am-cuoi-tuan' AND n.handoff='Điểm nhận demo B · Chủ nhật, 07:00–09:00')
           OR (n.slug='vat-tu-sau-mua' AND n.handoff='Điểm nhận demo C · Thứ bảy, 08:00–12:00');
        INSERT INTO goods_deliveries(need_id,quantity,title,delivery_day)
        SELECT n.id, 24, 'Đợt 1 · Bàn giao dụng cụ học tập (mô phỏng)', substr(u.created,1,10)
        FROM needs n JOIN updates u ON u.slug=n.slug
        WHERE n.slug='lop-hoc-sau-mua' AND n.name='Bộ dụng cụ học tập' AND n.topic='learning'
          AND u.title='Đã nhận 80 bộ dụng cụ học tập'
          AND (SELECT COALESCE(SUM(r.actual),0) FROM receipts r WHERE r.needId=n.id AND r.status='confirmed')>=24
        ORDER BY u.id LIMIT 1`);
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    database.close();
    throw error;
  }
  connection = database;
  return database;
}

type Value = string | number | Uint8Array | null;
type Row = Record<string, unknown>;
type Executor = (sql:string,values:Value[])=>Promise<Row[]>;
const transactionContext = new AsyncLocalStorage<Executor>();
let pool: pg.Pool | undefined;
let queue: Promise<unknown> = Promise.resolve();

function serialize<T>(work:()=>Promise<T>):Promise<T> {
  const next=queue.then(work,work);
  queue=next.catch(()=>undefined);
  return next;
}

const sqliteExecute:Executor = async (sql,values) => {
  const stmt=sqlite().prepare(sql);
  if (/^\s*(select|with)\b|\breturning\b/i.test(sql)) return stmt.all(...values);
  stmt.run(...values);
  return [];
};

function pgPool() {
  if (!pool) {
    pool=new pg.Pool({...postgresConfig(process.env.DATABASE_URL!),max:3,idleTimeoutMillis:15000});
    pool.on("error",()=>console.error("Góp Sức database pool connection was interrupted."));
  }
  return pool;
}

function postgres(peer: Pick<pg.PoolClient,"query">):Executor {
  return async (sql,values) => {
    let bind=0;
    const statement=sql.replace(/\?/g,()=>"$"+ ++bind)
      .replace(/c\.rowid/g,"c.position").replace(/\b(r\.)?rowid\b/g,"$1sequence")
      .replace(/\b(FROM|JOIN|INTO|UPDATE) (campaigns|needs|receipts|expenses|expense_photos|updates|update_photos|volunteer_shifts|volunteer_bookings|sessions|limits|request_replays|handoff_points|goods_deliveries|member_accounts|member_sessions|member_library|identities|creators|proposals|discussion|follows|notices)\b/gi,"$1 gopsuc.$2");
    const {rows}=await peer.query(statement,values.map(v=>v instanceof Uint8Array ? Buffer.from(v) : v));
    return rows.map(row=>{
      const columns: Record<string,string>={needid:"needId",needname:"needName",hasphoto:"hasPhoto",startsat:"startsAt"};
      return Object.fromEntries(Object.entries(row).map(([key,value])=>[
        columns[key]??key, ["received","spent","pledged","count","reserved","hasphoto","delivered","attended"].includes(key)?Number(value):value,
      ]));
    });
  };
}

export async function all<T = Row>(sql:string,...values:Value[]):Promise<T[]> {
  const active=transactionContext.getStore();
  if (active) return await active(sql,values) as T[];
  if (process.env.DATABASE_URL) return await postgres(pgPool())(sql,values) as T[];
  return await serialize(()=>sqliteExecute(sql,values)) as T[];
}

export async function get<T = Row>(sql:string,...values:Value[]):Promise<T | undefined> {
  return (await all<T>(sql,...values))[0];
}

function seed(d: DatabaseSync) {
  const add = d.prepare("INSERT INTO campaigns(slug,title,description,category,location,cover,goal,status,owner) VALUES(?,?,?,?,?,?,?,'active','organizer')");
  add.run("lop-hoc-sau-mua", "Góp lại lớp học sau mùa mưa", "Cùng sửa phòng học và chuẩn bị đồ dùng để một điểm trường miền núi có thể đón học sinh trở lại. Các khoản chi và mốc bàn giao được cập nhật công khai.", "Giáo dục", "Quảng Nam", "school", 60_000_000);
  add.run("bep-am-cuoi-tuan", "Bếp ấm cuối tuần", "Hỗ trợ một bếp cộng đồng chuẩn bị các phần ăn cho người đang chăm bệnh nhân. Có thể góp kinh phí hoặc gửi nguyên liệu theo danh sách.", "Thực phẩm", "Đà Nẵng", "meals", 25_000_000);
  add.run("vat-tu-sau-mua", "Vật tư cho ngày trở lại", "Góp bộ vệ sinh, chăn và chi phí vận chuyển để các gia đình sớm ổn định sinh hoạt.", "Cứu trợ", "Huế", "relief", 40_000_000);
  const need = d.prepare("INSERT INTO needs(slug,name,unit,target,handoff,topic) VALUES(?,?,?,?,?,?)");
  need.run("lop-hoc-sau-mua","Bộ dụng cụ học tập","bộ",120,"Điểm nhận demo A · Thứ bảy, 08:00–11:00","learning");
  need.run("lop-hoc-sau-mua","Bộ vệ sinh lớp học","bộ",30,"Điểm nhận demo A · Thứ bảy, 08:00–11:00","cleaning");
  need.run("bep-am-cuoi-tuan","Gạo đóng túi","kg",150,"Điểm nhận demo B · Chủ nhật, 07:00–09:00","food");
  need.run("vat-tu-sau-mua","Chăn sạch","chiếc",80,"Điểm nhận demo C · Thứ bảy, 08:00–12:00","blankets");
  const cash = d.prepare("INSERT INTO receipts(code,slug,kind,amount,status,name) VALUES(?,?,'cash',?,'confirmed',?)");
  for (const [slug, amount] of [["lop-hoc-sau-mua", 36_500_000], ["bep-am-cuoi-tuan", 12_400_000], ["vat-tu-sau-mua", 27_200_000]] as const) {
    cash.run(randomBytes(16).toString("hex"),slug,amount,"Dữ liệu mẫu");
  }
  d.prepare("INSERT INTO receipts(code,slug,kind,amount,status,actual,needId) VALUES(?,'lop-hoc-sau-mua','goods',80,'confirmed',80,1)").run(randomBytes(16).toString("hex"));
  d.prepare("INSERT INTO expenses(slug,title,amount,evidence) VALUES(?,?,?,?)").run("lop-hoc-sau-mua","Thay cửa và sửa nền hai phòng học",12_500_000,"Biên bản mô phỏng GS-001: sửa nền và thay cửa cho hai phòng học.");
  d.prepare("INSERT INTO updates(slug,title,body,image) VALUES(?,?,?,?)").run("lop-hoc-sau-mua","Đã nhận 80 bộ dụng cụ học tập","Ban tổ chức đã kiểm đếm và đóng gói 80 bộ. Điểm nhận vẫn mở vào sáng thứ bảy theo lịch đăng trên trang.", "school");
}

export const campaigns = (publicOnly = true) => all<Campaign>(`SELECT ${campaignFields} FROM campaigns c ${publicOnly ? "WHERE status!='draft'" : ""} ORDER BY c.rowid`)
export const campaign = (slug: string) => get<Campaign>(`SELECT ${campaignFields} FROM campaigns c WHERE slug=?`,slug)
export async function campaignImpact(slug: string): Promise<CampaignImpact | null> {
  const row = await campaign(slug);
  if (!row || row.status === "draft") return null;
  const {title,status,received,spent,goal}=row;
  const recent = await all<CampaignImpact["updates"][number]>("SELECT id,title,created FROM updates WHERE slug=? ORDER BY id DESC LIMIT 2",slug);
  return {slug,title,status,received,spent,goal,updates:recent};
}
export const needs = (slug?: string) => all<Need>(`
  SELECT n.*, COALESCE(SUM(CASE WHEN r.status='confirmed' THEN r.actual ELSE 0 END),0) AS received,
  COALESCE(SUM(CASE WHEN r.status='pending' THEN r.amount ELSE 0 END),0) AS pledged,
  COALESCE((SELECT SUM(d.quantity) FROM goods_deliveries d WHERE d.need_id=n.id),0) AS delivered,${pointFields}
  FROM needs n JOIN campaigns c ON c.slug=n.slug LEFT JOIN receipts r ON r.needId=n.id LEFT JOIN handoff_points p ON p.need_id=n.id
  WHERE ${slug ? "n.slug=?" : "c.status='active'"} GROUP BY n.id,p.need_id ORDER BY n.id`,...(slug ? [slug] : []))
export const goodsDeliveries=(slug:string,limit=20,offset=0)=>all<GoodsDelivery>(`
  SELECT d.id,d.need_id,d.quantity,d.title,d.delivery_day,d.update_id,n.name,n.unit FROM goods_deliveries d JOIN needs n ON n.id=d.need_id
  WHERE n.slug=? ORDER BY d.delivery_day DESC,d.id DESC LIMIT ? OFFSET ?`,slug,limit,offset);
export const updates = (slug: string) => all<Update>("SELECT u.*,EXISTS(SELECT 1 FROM update_photos p WHERE p.updateId=u.id) AS hasPhoto FROM updates u WHERE slug=? ORDER BY id DESC",slug)
export const publicUpdatePhoto = async (slug: string, id: number) => (await get<{image:Uint8Array}>(`
  SELECT p.image FROM update_photos p JOIN updates u ON u.id=p.updateId JOIN campaigns c ON c.slug=u.slug
  WHERE u.slug=? AND u.id=? AND c.status!='draft'
`,slug,id))?.image;
export const expenses = (slug: string) => all<Expense>(`
  SELECT e.id,e.title,e.amount,e.evidence,e.created,CASE WHEN p.is_public=1 THEN p.sha256 ELSE NULL END AS photo_sha,
    CASE WHEN p.is_public=0 THEN 1 ELSE 0 END AS photo_hidden
  FROM expenses e LEFT JOIN expense_photos p ON p.expense_id=e.id WHERE e.slug=? ORDER BY e.id DESC
`,slug);
export const publicExpensePhoto = (slug:string,id:number) => get<{image:Uint8Array;sha256:string}>(`
  SELECT p.image,p.sha256 FROM expense_photos p JOIN expenses e ON e.id=p.expense_id JOIN campaigns c ON c.slug=e.slug
  WHERE e.slug=? AND e.id=? AND p.is_public=1 AND c.status!='draft'
`,slug,id);
export const publicGifts = (slug: string) => all<{name:string;amount:number;note:string|null}>("SELECT COALESCE(name,'****') AS name,amount,note FROM receipts WHERE slug=? AND kind='cash' AND status='confirmed' ORDER BY rowid DESC LIMIT 8",slug)
export const receipt = (code: string) => get<Receipt>(`SELECT ${receiptFields} FROM receipts r LEFT JOIN needs n ON n.id=r.needId LEFT JOIN handoff_points p ON p.need_id=n.id WHERE r.code=?`,code)
export const GOODS_PAGE_SIZE = 15;
export const pendingGoods = (slug: string, offset = 0) => all<Receipt>(`SELECT ${receiptFields} FROM receipts r LEFT JOIN needs n ON n.id=r.needId LEFT JOIN handoff_points p ON p.need_id=n.id WHERE r.slug=? AND r.status='pending' AND r.kind='goods' ORDER BY r.rowid DESC LIMIT ? OFFSET ?`,slug, GOODS_PAGE_SIZE, offset)
export const pendingCounts = async () => new Map((await all<{slug:string;count:number}>("SELECT slug, COUNT(*) AS count FROM receipts WHERE kind='goods' AND status='pending' GROUP BY slug")).map(row => [row.slug,row.count]));
export const volunteerShifts = (slug: string) => all<VolunteerShift>(`
  SELECT s.*, (SELECT COUNT(*) FROM volunteer_bookings b WHERE b.shiftId=s.id AND b.status='booked') AS reserved,
    (SELECT COUNT(*) FROM volunteer_bookings b WHERE b.shiftId=s.id AND b.status='booked' AND b.checked_in_at IS NOT NULL) AS attended
  FROM volunteer_shifts s WHERE s.slug=? ORDER BY s.startsAt,s.id
`,slug)
export const publicOpenShifts = (now:string) => all<VolunteerShift>(`
  WITH upcoming AS (
    SELECT s.*, (SELECT COUNT(*) FROM volunteer_bookings b WHERE b.shiftId=s.id AND b.status='booked') AS reserved
    FROM volunteer_shifts s JOIN campaigns c ON c.slug=s.slug
    WHERE c.status='active' AND s.startsAt>?
  )
  SELECT * FROM upcoming WHERE reserved<capacity ORDER BY startsAt,id
`,now);
export const volunteerBooking = (code: string) => get<VolunteerBooking>(`
  SELECT b.code,s.slug,s.id AS "shiftId",s.title,s.location,s.startsAt,b.status,b.checked_in_at
  FROM volunteer_bookings b JOIN volunteer_shifts s ON s.id=b.shiftId WHERE b.code=?
`,code)
export const publicVolunteerCalendar = (slug:string,id:number) => get<Pick<VolunteerShift,"id"|"slug"|"title"|"location"|"startsAt">>(`
  SELECT s.id,s.slug,s.title,s.location,s.startsAt FROM volunteer_shifts s JOIN campaigns c ON c.slug=s.slug
  WHERE s.slug=? AND s.id=? AND c.status!='draft'
`,slug,id);
export class RuleError extends Error {}
export class ReceiptAccessError extends Error {
  constructor(){super("Bạn cần mở liên kết thao tác riêng của phiếu này.");}
}

const actionDigest = (value: string) => createHash("sha256").update(value).digest();
function requireReceiptAccess(stored: string | null | undefined, token: string | undefined) {
  if (!stored || !/^[a-f0-9]{64}$/.test(stored) || !token || !/^[a-f0-9]{64}$/.test(token) || !timingSafeEqual(Buffer.from(stored,"hex"),actionDigest(token))) {
    throw new ReceiptAccessError();
  }
}

export async function transaction<T>(action:()=>Promise<T>):Promise<T> {
  if (transactionContext.getStore()) return action();
  if (process.env.DATABASE_URL) {
    const peer=await pgPool().connect();
    try {
      await peer.query("BEGIN");
      await peer.query("SELECT pg_advisory_xact_lock(42870519)");
      const result=await transactionContext.run(postgres(peer),action);
      await peer.query("COMMIT");
      return result;
    } catch (error) {
      await peer.query("ROLLBACK").catch(()=>undefined);
      throw error;
    } finally {
      peer.release();
    }
  }
  return serialize(async ()=>{
    const d=sqlite();
    d.exec("BEGIN IMMEDIATE");
    try {
      const result=await transactionContext.run(sqliteExecute,action);
      d.exec("COMMIT");
      return result;
    } catch(error) {
      d.exec("ROLLBACK");
      throw error;
    }
  });
}

type ReplayScope="contribute"|"bookVolunteer"|"expense"|"delivery";
const digestHex=(value:string)=>actionDigest(value).toString("hex");
function privateActionToken(scope:ReplayScope,code:string,key?:string) {
  return key ? digestHex(`gopsuc:receipt-action:v1\0${scope}\0${code}\0${key}`) : randomBytes(32).toString("hex");
}
function writeOnce<T>(scope:ReplayScope,key:string|undefined,payload:unknown[],create:()=>Promise<{value:T;reference:string}>,replay:(reference:string)=>Promise<T>) {
  return transaction(async()=>{
    if(!key) return (await create()).value;
    const keyHash=digestHex(`gopsuc:request-key:v1\0${scope}\0${key}`);
    const payloadHash=digestHex(JSON.stringify(payload));
    const previous=await get<{payload_hash:string;reference:string}>("SELECT payload_hash,reference FROM request_replays WHERE key_hash=?",keyHash);
    if(previous) {
      if(previous.payload_hash!==payloadHash) throw new RuleError("Yêu cầu gửi lại khác nội dung đã lưu. Hãy mở phiếu cũ hoặc tạo yêu cầu mới.");
      return replay(previous.reference);
    }
    const result=await create();
    await all("INSERT INTO request_replays(key_hash,payload_hash,reference) VALUES(?,?,?)",keyHash,payloadHash,result.reference);
    return result.value;
  });
}

export function contribute(input: {slug:string;kind:"cash"|"goods";amount:number;needId?:number;name?:string;note?:string;pointRevision?:number;sepay?:boolean},key?:string,libraryToken?:string) {
  const expected=input.kind==="goods"?input.pointRevision:undefined;
  return writeOnce("contribute",key,[input.slug,input.kind,input.amount,input.kind==="goods"?input.needId??null:null,input.name||null,input.note||null,...(expected===undefined?[]:[expected]),...(input.sepay?["sepay-test"]:[])],async ()=>{
    if ((await campaign(input.slug))?.status !== "active") throw new RuleError("Chiến dịch đã ngừng nhận đóng góp.");
    let needId: number | null = null;
    let pointRevision:number|null=null;
    if (input.kind === "goods") {
      const need = (await needs(input.slug)).find((item) => item.id === input.needId);
      if (!need || input.amount > need.target - need.received - need.pledged) throw new RuleError("Số lượng vượt quá phần còn có thể đăng ký.");
      needId = need.id;
      pointRevision=need.point_revision??0;
      if(expected!==undefined&&expected!==pointRevision) throw new RuleError("Điểm tiếp nhận vừa thay đổi. Tải lại trang và xem địa chỉ, giờ nhận mới trước khi đặt hẹn.");
    }
    const code = randomBytes(16).toString("hex");
    const actionToken = input.kind === "cash" && !input.sepay ? privateActionToken("contribute",code,key) : null;
    await all("INSERT INTO receipts(code,slug,kind,amount,needId,name,note,action_hash,handoff_revision) VALUES(?,?,?,?,?,?,?,?,?)",code,input.slug,input.kind,input.amount,needId,input.name || null,input.note || null,actionToken ? actionDigest(actionToken).toString("hex") : null,pointRevision);
    if(libraryToken)await addActivity(libraryToken,"gift",code);
    if(input.sepay){
      const keyHash=digestHex("sepay-test:order:"+testMemo(code));
      await all("INSERT INTO request_replays(key_hash,payload_hash,reference) VALUES(?,?,?)",keyHash,digestHex(code),code);
    }
    return {reference:code,value:{gift:(await receipt(code))!,actionToken}};
  },async code=>{
    const gift=await receipt(code);
    if(!gift) throw new RuleError("Không còn tìm thấy phiếu đã lưu.");
    return {gift,actionToken:gift.kind==="cash"&&!input.sepay?privateActionToken("contribute",code,key):null};
  });
}

export function confirmCash(code: string, actionToken?: string) {
  return transaction(async ()=>{
    requireReceiptAccess((await get<{action_hash:string|null}>("SELECT action_hash FROM receipts WHERE code=? AND kind='cash'",code))?.action_hash,actionToken);
    const change = await get("UPDATE receipts SET status='confirmed', actual=amount WHERE code=? AND status='pending' RETURNING code",code);
    return { receipt: (await receipt(code))!, duplicate: !change };
  });
}

export function bookVolunteer(slug: string, id: number,key?:string,libraryToken?:string) {
  return writeOnce("bookVolunteer",key,[slug,id],async ()=>{
    if ((await campaign(slug))?.status!=="active") throw new RuleError("Chiến dịch đã ngừng nhận đăng ký.");
    const shift=(await volunteerShifts(slug)).find(row=>row.id===id);
    if (!shift || Date.parse(shift.startsAt)<=Date.now()) throw new RuleError("Ca này đã qua hoặc không còn mở.");
    if (shift.reserved>=shift.capacity) throw new RuleError("Ca này đã đủ người.");
    const code=randomBytes(16).toString("hex");
    const actionToken=privateActionToken("bookVolunteer",code,key);
    if(libraryToken)await addActivity(libraryToken,"shift",code);
    await all("INSERT INTO volunteer_bookings(code,shiftId,status,action_hash) VALUES(?,?,'booked',?)",code,id,actionDigest(actionToken).toString("hex"));
    return {reference:code,value:{booking:(await volunteerBooking(code))!,actionToken}};
  },async code=>{
    const booking=await volunteerBooking(code);
    if(!booking) throw new RuleError("Không còn tìm thấy phiếu tình nguyện đã lưu.");
    return {booking,actionToken:privateActionToken("bookVolunteer",code,key)};
  });
}

export function cancelVolunteer(code: string, actionToken?: string) {
  return transaction(async ()=>{
    requireReceiptAccess((await get<{action_hash:string|null}>("SELECT action_hash FROM volunteer_bookings WHERE code=?",code))?.action_hash,actionToken);
    const booking=(await volunteerBooking(code))!;
    if (booking.status==="cancelled") return booking;
    if (booking.checked_in_at) throw new RuleError("Phiếu đã điểm danh nên không thể hủy.");
    if (Date.parse(booking.startsAt)<=Date.now()) throw new RuleError("Ca đã bắt đầu và không thể hủy.");
    await all("UPDATE volunteer_bookings SET status='cancelled' WHERE code=?",code);
    return (await volunteerBooking(code))!;
  });
}

export function checkInVolunteer(role:Role,slug:string,code:string,now=Date.now()) {
  return transaction(async()=>{
    const c=await campaign(slug);
    if(!c||c.status==="draft"||(role!=="admin"&&c.owner!==role)) throw new RuleError("Không tìm thấy phiếu tình nguyện của chiến dịch đang chọn.");
    const booking=await volunteerBooking(code);
    if(!booking||booking.slug!==slug) throw new RuleError("Không tìm thấy phiếu tình nguyện của chiến dịch đang chọn.");
    if(booking.checked_in_at) return {booking,duplicate:true};
    if(booking.status!=="booked") throw new RuleError("Phiếu đã hủy, không thể điểm danh.");
    if(!canCheckIn(booking.startsAt,now)) throw new RuleError("Chỉ điểm danh từ 1 giờ trước đến 12 giờ sau giờ bắt đầu ca.");
    await all("UPDATE volunteer_bookings SET checked_in_at=? WHERE code=?",new Date(now).toISOString(),code);
    return {booking:(await volunteerBooking(code))!,duplicate:false};
  });
}

export function recordDelivery(role:Role,slug:string,input:{needId:number;quantity:number;title:string;day:string;updateId?:number},key?:string) {
  return writeOnce("delivery",key,[slug,input.needId,input.quantity,input.title,input.day,input.updateId||null],async()=>{
    const c=await campaign(slug);
    if(!c||c.status==="draft"||(role!=="admin"&&c.owner!==role)) throw new RuleError("Chỉ ghi bàn giao cho chiến dịch đã công bố mà bạn quản lý.");
    const need=(await needs(slug)).find(item=>item.id===input.needId);
    if(!need) throw new RuleError("Hiện vật không thuộc chiến dịch này.");
    if(!Number.isInteger(input.quantity)||input.quantity<1||input.quantity>need.received-(need.delivered??0)) throw new RuleError("Số bàn giao vượt số đã nhận còn lại hoặc không hợp lệ.");
    if(!validDay(input.day)||input.day>vnToday()) throw new RuleError("Chọn ngày bàn giao đã diễn ra theo giờ Việt Nam.");
    if(input.updateId&&!await get("SELECT id FROM updates WHERE id=? AND slug=?",input.updateId,slug)) throw new RuleError("Bài cập nhật không thuộc chiến dịch này.");
    await all("INSERT INTO goods_deliveries(need_id,quantity,title,delivery_day,update_id) VALUES(?,?,?,?,?)",need.id,input.quantity,input.title,input.day,input.updateId||null);
    return {reference:"saved",value:undefined};
  },async()=>undefined);
}

export function recordExpense(role:Role,slug:string,input:{title:string;amount:number;evidence:string},photo?:Uint8Array,key?:string) {
  if(role!=="admin") throw new RuleError("Cần quyền quản trị để ghi khoản chi đã duyệt.");
  return writeOnce("expense",key,[slug,input.title,input.amount,input.evidence,photo?createHash("sha256").update(photo).digest("hex"):null],async()=>{
    await manage(role,slug,"expense",{...input,publishPhoto:photo?1:0},photo);
    return {reference:"saved",value:undefined};
  },async()=>undefined);
}

export function manage(role: Role, slug: string, action: string, input: Record<string, string | number>, photo?: Uint8Array) {
  return transaction(async ()=>{
    const c = await campaign(slug);
    if (action === "create") {
      if (c) throw new RuleError("Mã chiến dịch đã tồn tại.");
      await all("INSERT INTO campaigns(slug,title,description,category,location,cover,goal,status,owner,pin) VALUES(?,?,?,?,?,?,?,'draft',?,?)",slug,input.title,input.description,input.category,input.location,input.cover,input.goal,role,input.pin??'');
      return;
    }
    if (!c || (role !== "admin" && c.owner !== role)) throw new RuleError("Bạn không có quyền với chiến dịch này.");
    if(action==="setPin" || (action==="editDraft" && input.pin!==undefined)){
      if(c.status==="closed")throw new RuleError("Chiến dịch đã đóng.");
      if(input.pin!==c.pin)await all("UPDATE campaigns SET pin=?,pin_demo=0 WHERE slug=?",input.pin,slug);
      if(action==="setPin")return;
    }
    if (action === "editDraft") {
      if (c.status !== "draft") throw new RuleError("Chỉ chỉnh sửa được chiến dịch đang chờ duyệt.");
      await all("UPDATE campaigns SET title=?,description=?,category=?,location=?,cover=?,goal=? WHERE slug=?",input.title,input.description,input.category,input.location,input.cover,input.goal,slug);
    } else if (action === "publish" || action === "close") {
      if (role !== "admin") throw new RuleError("Cần quyền quản trị.");
      if ((action === "publish" && c.status !== "draft") || (action === "close" && c.status !== "active")) throw new RuleError("Trạng thái hiện tại không cho phép thao tác này.");
      await all("UPDATE campaigns SET status=? WHERE slug=?",action === "publish" ? "active" : "closed",slug);
    } else if (action==="addShift") {
      const date=String(input.startLocal);
      const start=new Date(date+":00+07:00");
      const local=Number.isFinite(start.getTime()) ? new Date(start.getTime()+7*3600_000).toISOString().slice(0,16) : "";
      if (c.status==="closed" || local!==date || start.getTime()<=Date.now()) throw new RuleError("Chọn thời gian ca trong tương lai.");
      await all("INSERT INTO volunteer_shifts(slug,title,location,startsAt,capacity) VALUES(?,?,?,?,?)",slug,input.title,input.location,start.toISOString(),input.capacity);
    } else if (action === "need") {
      if (c.status === "closed") throw new RuleError("Chiến dịch đã đóng.");
      await all("INSERT INTO needs(slug,name,unit,target,handoff,topic) VALUES(?,?,?,?,?,?)",slug,input.name,input.unit,input.target,input.handoff,input.topic);
    } else if(action==="savePoint") {
      if(c.status==="closed") throw new RuleError("Chiến dịch đã đóng.");
      const item=await get("SELECT id FROM needs WHERE id=? AND slug=?",input.needId,slug);
      if(!item||input.publishPoint!=="yes") throw new RuleError("Chọn đúng hiện vật và xác nhận hướng dẫn được phép công khai.");
      await all(`INSERT INTO handoff_points(need_id,name,address,hours,map_enabled) VALUES(?,?,?,?,?)
        ON CONFLICT(need_id) DO UPDATE SET name=excluded.name,address=excluded.address,hours=excluded.hours,map_enabled=excluded.map_enabled,revision=handoff_points.revision+1
        WHERE handoff_points.name<>excluded.name OR handoff_points.address<>excluded.address OR handoff_points.hours<>excluded.hours OR handoff_points.map_enabled<>excluded.map_enabled`,
        input.needId,input.pointName,input.address,input.hours,input.mapEnabled==="yes"?1:0);
    } else if (action === "update") {
      const post = (await get<{id:number}>("INSERT INTO updates(slug,title,body,image) VALUES(?,?,?,?) RETURNING id",slug,input.title,input.body,photo ? "" : input.image))!;
      if (photo) await all("INSERT INTO update_photos VALUES(?,?)",post.id,photo);
    } else if (action === "expense") {
      if (role !== "admin") throw new RuleError("Cần quyền quản trị để ghi khoản chi đã duyệt.");
      if (Number(input.amount) > c.received - c.spent) throw new RuleError("Khoản chi vượt quá số dư.");
      if (photo && input.publishPhoto!==1) throw new RuleError("Xác nhận ảnh đã che thông tin riêng tư trước khi công khai.");
      const expense=(await get<{id:number}>("INSERT INTO expenses(slug,title,amount,evidence) VALUES(?,?,?,?) RETURNING id",slug,input.title,input.amount,input.evidence))!;
      if (photo) await all("INSERT INTO expense_photos(expense_id,image,sha256) VALUES(?,?,?)",expense.id,photo,createHash("sha256").update(photo).digest("hex"));
    } else if (action === "hideExpensePhoto") {
      if (role!=="admin") throw new RuleError("Cần quyền quản trị để ẩn ảnh chứng từ.");
      const updated=await get("UPDATE expense_photos SET is_public=0 WHERE expense_id=(SELECT id FROM expenses WHERE id=? AND slug=?) AND is_public=1 RETURNING expense_id",input.expenseId,slug);
      if (!updated) throw new RuleError("Ảnh đã ẩn hoặc không thuộc chiến dịch này.");
    } else if (action === "receive" || action === "cancel") {
      const gift = await receipt(String(input.code));
      if (!gift || gift.slug !== slug || gift.kind !== "goods" || gift.status !== "pending") throw new RuleError("Phiếu đã xử lý hoặc không hợp lệ.");
      if (action === "receive" && Number(input.actual) > gift.amount) throw new RuleError("Số thực nhận không thể vượt quá số đã hẹn.");
      await all("UPDATE receipts SET status=?,actual=? WHERE code=?",action === "receive" ? "confirmed" : "cancelled",action === "receive" ? input.actual : null,gift.code);
    } else throw new RuleError("Thao tác không hợp lệ.");
    if(["update","expense","close","addShift","need"].includes(action))await notifyFollowers(slug,action==="close"?"Chiến dịch đã kết thúc":action==="need"?"Nhu cầu mới: "+input.name:(action==="expense"?"Khoản chi: ":action==="addShift"?"Ca mới: ":"Cập nhật: ")+input.title);
  });
}

export const testMemo=(code:string)=>"GS"+code.slice(0,16).toUpperCase();

export function settleTestPayment(id:number,memo:string,amount:number){
  return transaction(async()=>{
    const key=digestHex("sepay-test:event:"+id);
    const order=await get<{reference:string}>("SELECT reference FROM request_replays WHERE key_hash=?",digestHex("sepay-test:order:"+memo));
    if(!order)return false;
    const hash=digestHex(memo+":"+amount);
    const prior=await get<{payload_hash:string}>("SELECT payload_hash FROM request_replays WHERE key_hash=?",key);
    if(prior)return prior.payload_hash===hash;
    const changed=await get("UPDATE receipts SET status='confirmed',actual=amount WHERE code=? AND amount=? AND kind='cash' AND status='pending' AND action_hash IS NULL RETURNING code",order.reference,amount);
    if(!changed)return false;
    await all("INSERT INTO request_replays(key_hash,payload_hash,reference) VALUES(?,?,?)",key,hash,order.reference);
    return true;
  });
}

async function addActivity(token:string,kind:"gift"|"shift",code:string){
  const row=await get("INSERT INTO member_library(member_id,kind,reference,added) SELECT member_id,?,?,? FROM member_sessions WHERE token_hash=? AND expires_at>? RETURNING reference",kind,code,Date.now(),createHash("sha256").update(token).digest("hex"),Date.now());
  if(!row)throw new RuleError("Phiên đã hết hạn. Hãy đăng nhập lại hoặc bỏ chọn lưu phiếu.");
}

export async function notifyFollowers(slug:string,message:string){
  const followers=await all<{member_id:string}>("SELECT member_id FROM follows WHERE slug=?",slug);
  for(let i=0;i<followers.length;i+=100){
    const batch=followers.slice(i,i+100);
    await all("INSERT INTO notices(id,member_id,slug,message,created) VALUES "+batch.map(()=>"(?,?,?,?,?)").join(","),...batch.flatMap(f=>[randomBytes(16).toString("hex"),f.member_id,slug,message,Date.now()]));
  }
}
