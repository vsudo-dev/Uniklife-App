import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@/lib/theme";
export default function Search(){const [q,setQ]=useState('');return <View style={s.page}><Stack.Screen options={{headerShown:true,title:'Search',headerStyle:{backgroundColor:colors.surface},headerTintColor:colors.text}}/><View style={s.box}><Ionicons name="search" color={colors.muted} size={20}/><TextInput autoFocus value={q} onChangeText={setQ} placeholder="People, businesses, products…" placeholderTextColor={colors.muted} style={s.input}/></View><Text style={s.hint}>{q?'Search results will use the shared Supabase search index.':'Search the Unikbiz network.'}</Text></View>};const s=StyleSheet.create({page:{flex:1,backgroundColor:colors.bg,padding:16},box:{height:53,backgroundColor:colors.surface,borderRadius:14,paddingHorizontal:14,flexDirection:'row',alignItems:'center',gap:10},input:{flex:1,color:colors.text,fontSize:16},hint:{color:colors.muted,textAlign:'center',marginTop:45}});
