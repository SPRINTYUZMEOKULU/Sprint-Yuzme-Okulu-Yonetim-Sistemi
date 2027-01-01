export const pools = {
  ogretmenevi:{name:"Konyaaltı Öğretmenevi",coords:"36.864045,30.633857"},
  lara:{name:"Lara City Live Hotel",coords:"36.852770,30.755090"},
  meltem: {name:"Meltem Hasan Subaşı",coords:"36.887373,30.666044"},
  muratpasa: {name:"Muratpaşa Süleyman Erol Olimpik",coords:"36.87367542421872,30.722743785720525"}
};
export function schoolRoute(key:keyof typeof pools){
 return "https://www.google.com/maps/dir/?api=1&destination="+pools[key].coords;
}
export function directions(name:string|null|undefined,lat?:unknown,lng?:unknown){
 if(!name)return "";
 const key=/[oö][gğ]retmen\s*ev/i.test(name)?"ogretmenevi":/terra\s*city|city\s*live|li[fv]e\s*city|city\s*life/i.test(name)?"lara":/hasan suba[şs][ıi]|meltem/i.test(name)?"meltem":/\berol\b/i.test(name)?"muratpasa":"";
 if(key)return schoolRoute(key);
 const x=Number(lat),y=Number(lng);
 return x>36 && x<38 && y>29 && y<33 ? "https://www.google.com/maps/dir/?api=1&destination="+x+","+y : "";
}
