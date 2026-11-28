import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

export function CoalitionFlag({ emblem, color }: { emblem: string | null; color: string }) {
  return (
    <View style={flagStyles.flag}>
      <Svg width={72} height={108} viewBox="0 0 72 108">
        <Path d="M0 0H72V82L36 108L0 82Z" fill={color} />
      </Svg>
      {emblem && (
        <Image
          source={{ uri: emblem }}
          contentFit="contain"
          tintColor="#fff"
          style={flagStyles.emblem}
        />
      )}
    </View>
  );
}
const flagStyles = StyleSheet.create({
  flag: { width: 72, height: 108 },
  emblem: { position: "absolute", left: 12, top: 22, width: 48, height: 48 },
});
