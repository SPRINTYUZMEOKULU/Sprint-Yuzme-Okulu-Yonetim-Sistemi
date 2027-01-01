export const pools = {
  meltem: {name:"Meltem Hasan Subaşı",coords:"36.887373,30.666044"},
  muratpasa: {name:"Muratpaşa Süleyman Erol Olimpik",coords:"36.87367542421872,30.722743785720525"}
};
export function directions(name:string|null|undefined,lat?:unknown,lng?:unknown){
 if(!name)return "";
 const key=/hasan suba[şs][ıi]|meltem/i.test(name)?"meltem":/s[üu]leyman erol/i.test(name)?"muratpasa":"";
 if(key)return "https://panel.larayuzmekursu.com/on-kayit/yol/"+key;
 const x=Number(lat),y=Number(lng);
 return x>36 && x<38 && y>29 && y<33 ? "https://www.google.com/maps/dir/?api=1&destination="+x+","+y : "";
}
