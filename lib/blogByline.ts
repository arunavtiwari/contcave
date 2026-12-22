export function splitByline(byline: string) {
  const [name, role] = byline.split("|").map((part) => part.trim());
  return { name, role };
}
