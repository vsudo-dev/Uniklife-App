import { useEffect } from "react";
import { shadow } from "@/lib/shadow";
import { StyleSheet, Text, View } from "react-native";
import { sheet } from "@/lib/sheet";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from "react-native-reanimated";

const AnimatedView = Animated.createAnimatedComponent(View);

/** Native counterpart of the web auth boot screen. */
export function LaunchSplash({ ready, onComplete }: { ready: boolean; onComplete: () => void }) {
  const orbit = useSharedValue(0); const progress = useSharedValue(0); const opacity = useSharedValue(1);
  useEffect(() => { orbit.value = withRepeat(withTiming(1, { duration: 3600, easing: Easing.linear }), -1, false); progress.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, false); }, [orbit, progress]);
  /* 120ms, not 640: once auth has resolved, every further millisecond on this
     screen is added latency wearing a nice animation. The short beat is only
     there so the fade never starts mid-frame with the app half-painted behind
     it. */
  useEffect(() => { if (!ready) return; opacity.value = withDelay(120, withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }, (finished) => { if (finished) runOnJS(onComplete)(); })); }, [ready, opacity, onComplete]);
  const screenStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const orbitStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${orbit.value * 360}deg` }] }));
  const reverseStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${-orbit.value * 360}deg` }] }));
  const trackStyle = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(progress.value, [0, 1], [-118, 190]) }] }));
  return <AnimatedView accessibilityLabel="Loading Unikbiz" style={[styles.root, screenStyle]}><LinearGradient colors={["#09111F", "#101D4A", "#09111F"]} style={StyleSheet.absoluteFill}/><View style={[styles.glow, styles.glowOne]}/><View style={[styles.glow, styles.glowTwo]}/><AnimatedView style={[styles.ring, styles.ringOuter, orbitStyle]}/><AnimatedView style={[styles.ring, styles.ringInner, reverseStyle]}/><AnimatedView style={[styles.orbit, orbitStyle]}><View style={[styles.node, styles.blueNode]}/></AnimatedView><AnimatedView style={[styles.orbit, styles.orbitTwo, reverseStyle]}><View style={[styles.node, styles.purpleNode]}/></AnimatedView><AnimatedView style={[styles.orbit, styles.orbitThree, orbitStyle]}><View style={[styles.node, styles.mintNode]}/></AnimatedView><View style={styles.content}><View style={styles.mark}><Text style={styles.markText}>U</Text></View><Text style={styles.word}>Unik<Text style={styles.wordAccent}>biz</Text></Text><View style={styles.track}><AnimatedView style={[styles.trackFill, trackStyle]}/></View><Text style={styles.status}>{ready ? "Preparing your business network" : "Restoring your workspace"}</Text></View></AnimatedView>;
}

const styles = sheet({ root:{position:"absolute",left:0,right:0,top:0,bottom:0,zIndex:50,alignItems:"center",justifyContent:"center",overflow:"hidden"},content:{alignItems:"center",width:"100%",zIndex:2},glow:{position:"absolute",borderRadius:9999},glowOne:{width:460,height:460,backgroundColor:"rgba(79,70,229,0.28)",top:"19%",transform:[{scaleX:1.35}]},glowTwo:{width:300,height:300,backgroundColor:"rgba(29,78,216,0.22)",bottom:-100,left:-70},ring:{position:"absolute",borderColor:"rgba(255,255,255,0.1)",borderWidth:1,borderRadius:9999},ringOuter:{width:330,height:330},ringInner:{width:205,height:205,borderColor:"rgba(191,219,254,0.16)"},orbit:{position:"absolute",width:276,height:276,alignItems:"flex-end",justifyContent:"center"},orbitTwo:{width:220,height:220,alignItems:"flex-start"},orbitThree:{width:165,height:165,alignItems:"center",justifyContent:"flex-start"},node:{width:7,height:7,borderRadius:7,boxShadow: shadow(0, 0, 12, "#60A5FA", 0.9),},blueNode:{backgroundColor:"#BFDBFE"},purpleNode:{backgroundColor:"#DDD6FE"},mintNode:{backgroundColor:"#A7F3D0",boxShadow: shadow(0, 0, 12, "#A7F3D0", 0.9)},mark:{width:58,height:58,borderRadius:18,alignItems:"center",justifyContent:"center",backgroundColor:"#2563EB",borderWidth:1,borderColor:"rgba(255,255,255,0.26)",boxShadow: shadow(0, 0, 22, "#2563EB", 0.7),},markText:{color:"#fff",fontWeight:"900",fontSize:25,letterSpacing:-1},word:{marginTop:13,color:"#fff",fontSize:19,fontWeight:"900",letterSpacing:-1.1},wordAccent:{color:"#93C5FD"},track:{marginTop:28,height:3,width:128,overflow:"hidden",backgroundColor:"rgba(255,255,255,0.17)",borderRadius:4},trackFill:{width:64,height:"100%",borderRadius:4,backgroundColor:"#93C5FD"},status:{marginTop:12,color:"rgba(219,234,254,0.8)",fontSize:12,fontWeight:"600",letterSpacing:.2} });
