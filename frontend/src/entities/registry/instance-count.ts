export function formatInstanceCount(count: number): string {
  return count === 1 ? "1 instance" : `${count.toString()} instances`;
}
