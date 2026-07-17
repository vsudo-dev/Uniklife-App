export type ThemeMode = "light" | "dark";
const light = { bg:"#F7F9FC",surface:"#FFFFFF",card:"#FFFFFF",text:"#132238",muted:"#64748B",border:"#E4EAF2",blue:"#2166E5",green:"#0E9F6E",orange:"#E87931",danger:"#E5484D",softBlue:"#EAF2FF",softMint:"#E8F8F2" };
const dark = { bg:"#07111F",surface:"#101D2D",card:"#142338",text:"#F5F8FC",muted:"#8EA1B8",border:"#263952",blue:"#6EA8FF",green:"#5DD6A8",orange:"#FDBA74",danger:"#FB7185",softBlue:"#153761",softMint:"#12372D" };
/** Mutable tokens let existing native components redraw from one product theme source. */
export const colors = { ...light };
export const applyTheme = (mode: ThemeMode) => Object.assign(colors, mode === "dark" ? dark : light);
