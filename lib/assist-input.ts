import { z } from "zod";
import { days, giveModes, goodsTopics, parts, units, validDay } from "./assist.ts";
import { MAX_DEMO_CASH, MIN_DEMO_CASH } from "./domain.ts";

export const assistFiltersShape={
  modes:z.array(z.enum(giveModes)),location:z.string(),day:z.enum(days),date:z.string(),part:z.enum(parts),role:z.string(),
  items:z.array(z.strictObject({topic:z.enum(goodsTopics),quantity:z.number().int().nullable(),unit:z.enum(units)})),
  money:z.number().int().nullable(),
};

export const assistFiltersSchema=z.strictObject({...assistFiltersShape,
  modes:assistFiltersShape.modes.max(3).refine(modes=>new Set(modes).size===modes.length),
  location:z.string().trim().max(60),date:z.string().refine(value=>!value||validDay(value)),role:z.string().trim().max(40),
  items:z.array(z.strictObject({topic:z.enum(goodsTopics),quantity:z.number().int().min(1).max(100_000).nullable(),unit:z.enum(units)})).max(4).refine(items=>new Set(items.map(item=>item.topic)).size===items.length),
  money:z.number().int().min(MIN_DEMO_CASH).max(MAX_DEMO_CASH).nullable(),
});
