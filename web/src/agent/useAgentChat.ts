import { use } from 'react';
import { AgentChatContext, type AgentChatValue } from '@/agent/AgentChatContext';

export function useAgentChat(): AgentChatValue | null {
  return use(AgentChatContext);
}
