/** The conversations waiting for the person, but for the one on screen (lib/waiting-sessions.ts). */
import { useMemo } from "react";
import { useNavigate } from "react-router";
import type { SessionInfo } from "@prismshadow/penguin-server/api";
import { useConversationId } from "../lib/session-app-dock";
import { noteSessionSeen } from "../lib/session-seen";
import { othersWaiting } from "../lib/waiting-sessions";
import { useProject } from "./project";
import { useSessions } from "./sessions";

export function useWaitingSessions(): readonly SessionInfo[] {
  const { waiting } = useSessions();
  const openId = useConversationId();
  return useMemo(() => othersWaiting(waiting, openId), [waiting, openId]);
}

/** Opens a conversation as its row in the sidebar does: read, and its Agent the current one. */
export function useOpenWaiting(): (session: SessionInfo) => void {
  const navigate = useNavigate();
  const { currentProject, setCurrentAgentId } = useProject();
  return (session) => {
    noteSessionSeen(currentProject?.projectId ?? null, session.sessionId, session.lastActiveAt);
    setCurrentAgentId(session.agentId);
    void navigate(`/chat/${session.sessionId}`);
  };
}
