export type ActionStatus = "idle" | "success" | "error";

export interface ActionState {
  status: ActionStatus;
  message: string;
}

export const initialActionState: ActionState = {
  status: "idle",
  message: "",
};
