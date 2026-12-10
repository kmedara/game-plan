/**
 * One person on the attendance list, with call, text, or a private chat.
 */

import { Text, View } from 'react-native';
import type { TeamMember } from '@gameplan/types';
import { ContactButtons } from '@/src/contact-buttons';
import { useDownloadUrl } from '@/src/media';
import { ProfilePhoto } from '@/src/ui';

export const AttendanceRow = ({
  userId,
  name,
  note,
  member,
  self,
  onError,
}: {
  userId: string;
  name: string;
  /** A short line under the name, such as who answered for a child. */
  note?: string;
  member: TeamMember | undefined;
  self: boolean;
  onError: (message: string) => void;
}) => {
  const photo = useDownloadUrl(member?.photoKey, { userId });
  return (
    <View className="mb-2 flex-row items-center">
      <ProfilePhoto name={name} uri={photo} size={36} />
      <View className="ml-3 flex-1">
        <Text className="text-base text-ink">{name}</Text>
        {note !== undefined ? <Text className="text-sm text-muted">{note}</Text> : null}
      </View>
      {!self ? <ContactButtons userId={userId} phone={member?.phoneNumber} onError={onError} /> : null}
    </View>
  );
};
