/** A handler named after its event, as the operations of the engine are: `transfer_made.record_activity`. */
export function handlerLabel(event: string, handler: string): string {
  return `${event}.${handler}`;
}
