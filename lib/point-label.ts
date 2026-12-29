// Keep seeded point identifiers intact while presenting a natural label.
export function pointLabel(value: string) {
  return value.replace(/^Điểm nhận demo ([ABC])(?= · |$)/, "Điểm nhận $1");
}
