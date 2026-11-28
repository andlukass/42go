import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { type Profile, useSearchPhoto, useUserAvatarState } from "./api";

export function useDecodedAvatar(user?: Partial<Pick<Profile, "id">> & Pick<Profile, "image">) {
  const avatar = useUserAvatarState(user?.id ? { id: user.id, image: user.image } : undefined);
  const seatPhoto = useSearchPhoto(user?.id ? undefined : user?.image?.versions?.small);
  const uri = avatar.uri ?? seatPhoto.data;
  const loading = avatar.loading || seatPhoto.isFetching;
  const decoded = useQuery({
    queryKey: ["42", "decoded-avatar", user?.id, uri],
    queryFn: () => (uri ? Image.loadAsync(uri) : null),
    enabled: !!uri,
    staleTime: Infinity,
    retry: false,
  });
  return {
    image: decoded.data,
    loading: loading || (!!uri && !decoded.data && (decoded.isPending || decoded.isFetching)),
  };
}
