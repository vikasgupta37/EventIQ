import { AppError } from "./app-error";
import { create_event_plan } from "./engines";
import type { EventState } from "./types";
import { eventSchema, type EventEdit } from "./validation";

const savedEventFields = eventSchema.strip();

export function replanEvent(
  state: EventState,
  { expectedVersion, ...fields }: EventEdit,
) {
  if (expectedVersion !== undefined && expectedVersion !== state.version)
    throw new AppError(
      409,
      "This event changed since you opened it. Refresh the page and review the latest details before saving.",
    );
  const input = eventSchema.parse({
    ...savedEventFields.parse(state),
    ...fields,
  });
  return create_event_plan(input, state.id, state);
}
