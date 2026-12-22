export function coordinates(value?:string):[number,number]|undefined {
  if(!value || !/^-?\d{1,3}(?:\.\d{1,10})?,\s*-?\d{1,3}(?:\.\d{1,10})?$/.test(value))return;
  const [lat,lng]=value.split(",").map(Number);
  if(Math.abs(lat)<=85.051128 && Math.abs(lng)<=180)return [lat,lng];
}
export const validPin=(s:string)=>s===""||!!coordinates(s);
