import { z } from "zod";

export const usernameInput=z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9_]{2,31}$/);
export const passwordInput=z.string().min(12).max(128);
export const memberFields=z.object({display_name:z.string().trim().min(2).max(60),area:z.string().trim().max(60),about:z.string().trim().max(240)});
export type MemberFields=z.infer<typeof memberFields>;
export type MemberProfile=MemberFields&{username:string};
export const memberSessionCookie=process.env.NODE_ENV==="production"?"gopsuc_member":"gopsuc_member_dev";
