"use client";
import {useEffect} from "react";
export default function RestoreList({identity}:{identity:string}){
 useEffect(()=>{
 const key="sprint:request-list:"+identity;
 try{const pos=sessionStorage.getItem(key);if(pos!==null){sessionStorage.removeItem(key);window.scrollTo(0,Number(pos))}}catch{}
 function save(e:MouseEvent){if(e.target instanceof Element&&e.target.closest("a.tcard")&&!e.metaKey&&!e.ctrlKey){try{sessionStorage.setItem(key,String(window.scrollY))}catch{}}}
 document.addEventListener("click",save,true);
 return ()=>document.removeEventListener("click",save,true);
 },[identity]);return null;
}