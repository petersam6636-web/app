import { createGroupConversation } from "@/lib/conversation-service";

export async function createGroup(
  name: string,
  description: string,
  participantUserIds: string[],
  groupLogo: File | null,
  addMember: boolean,
  userId: string
) {
  void addMember;
  return createGroupConversation(
    userId,
    name,
    description,
    participantUserIds,
    groupLogo
  );
}
