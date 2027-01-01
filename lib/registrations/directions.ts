const sections={meltem:"meltem",muratpasa:"suleyman-erol",ogretmenevi:"ogretmenevi",lara:"terracity"} as const;
export function schoolRoute(key:keyof typeof sections){
 return "https://sprintyuzmekursu.com/iletisim/#havuz-"+sections[key];
}
export function directions(name:string|null|undefined,lat?:unknown,lng?:unknown){
 if(!name)return "";
 const key=/[oö][gğ]retmen\s*ev/i.test(name)?"ogretmenevi":/terra\s*city|city\s*live|li[fv]e\s*city|city\s*life/i.test(name)?"lara":/hasan suba[şs][ıi]|meltem/i.test(name)?"meltem":/\berol\b/i.test(name)?"muratpasa":"";
 if(key)return schoolRoute(key);
 const x=Number(lat),y=Number(lng);
 return x>36 && x<38 && y>29 && y<33 ? "https://www.google.com/maps/dir/?api=1&destination="+x+","+y : "";
}
