import { Text, View, StyleSheet } from "react-native";
import { BookOpen, Users, Video } from "lucide-react-native";
import { LearningPhoto } from "./launch-splash";

/** Static companion to the launch sequence keeps authentication calm and quick. */
export function BusinessLoginHero({ safeTop }: { safeTop: number }) {
  return <View style={[styles.hero, { paddingTop: safeTop + 16 }]}>
    <View style={styles.brand}><BookOpen size={22} color="#E3C492" /><Text style={styles.name}>Unikbiz</Text><Text style={styles.badge}>LEARN & BELONG</Text></View>
    <View style={styles.photos}>{[0, 1, 2, 3].map(index => <View key={index} style={[styles.photo, { transform: [{ rotate: `${[-5, 4, -3, 6][index]}deg` }] }]}><LearningPhoto index={index} width={100} height={125} /></View>)}</View>
    <View style={styles.tags}><BookOpen size={14} color="#E3C492" /><Text style={styles.tag}>Courses</Text><Video size={14} color="#E3C492" /><Text style={styles.tag}>Live sessions</Text><Users size={14} color="#E3C492" /><Text style={styles.tag}>Community</Text></View>
  </View>;
}
const styles = StyleSheet.create({
  hero: { backgroundColor: "#08152B", paddingBottom: 24, overflow: "hidden" },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 22 },
  name: { color: "#FFF", fontWeight: "700", fontSize: 22 },
  badge: { marginLeft: "auto", color: "#E3C492", fontSize: 9, letterSpacing: 1 },
  photos: { flexDirection: "row", justifyContent: "center", gap: 10, marginVertical: 25 },
  photo: { width: 100, height: 125, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: "#526075", backgroundColor: "#203149" },
  tags: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  tag: { color: "#CAD5E5", fontSize: 11, marginRight: 6 },
});
