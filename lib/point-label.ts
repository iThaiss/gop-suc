// Keep seeded point identifiers intact while presenting a natural label.
export function pointLabel(value: string) {
  return value
    .replace(/^Điểm nhận demo ([ABC])(?= · |$)/, "Điểm nhận $1")
    .replace(/\s*·\s*địa điểm minh họa \(không đến trực tiếp\)/gi, "");
}
