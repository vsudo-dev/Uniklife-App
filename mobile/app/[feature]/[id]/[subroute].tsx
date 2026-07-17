import { Redirect, useLocalSearchParams } from "expo-router";
/** Deep web routes (e.g. businesses/:slug/workspace, content/:kind/:slug) remain addressable on mobile. */
export default function DeepRoute(){const {feature,id}=useLocalSearchParams<{feature:string;id:string}>();return <Redirect href={`/${feature}/${id}` as never}/>}
