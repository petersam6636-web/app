import { useLocalSearchParams } from "expo-router";
import LinkFlow from "@/components/LinkFlow";

export default function LinkPage() {
  const params = useLocalSearchParams<{
    id?: string | string[];
  }>();

  const rawUserId = Array.isArray(params.id)
    ? params.id[0]
    : params.id;

  return (
    <LinkFlow
      key={rawUserId ?? "invalid"}
      ownerId={rawUserId ?? null}
    />
  );
}