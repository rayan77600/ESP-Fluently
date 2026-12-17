import type { UserPreview } from "@/types";
import { USE_MOCKS } from "@/lib/api/client";
import { createMockChat } from "./mockChat";
import { createSocketChat } from "./socketChat";
import type { ChatConnection } from "./types";

export type { ChatConnection, ConnectionStatus, TypingEvent } from "./types";

export function createChatConnection(me: UserPreview): ChatConnection {
  return USE_MOCKS ? createMockChat(me) : createSocketChat();
}
