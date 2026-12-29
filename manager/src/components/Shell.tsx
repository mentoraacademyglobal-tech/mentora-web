'use client';
import Updates from '@/components/Updates';
import type {Academy} from '@/lib/academies';
import AccessibleDialog from './ui/AccessibleDialog';
import Link from 'next/link';
import Image from 'next/image';
import {usePathname, useRouter} from 'next/navigation';
import {useState} from 'react';
import {LayoutDashboard, ChevronDown, ChevronRight, Search, Mail, PanelLeftClose, PanelLeftOpen, LogOut, Shield, Menu, X, Building2} from 'lucide-react';
import {navigation} from '@/lib/modules';
import {demoMode} from '@/lib/demo';
import {logoutManager} from '@/lib/logout';

export default function Shell({children,academy,canSwitch,permissions=['*'],name='Administrator'}:{children:React.ReactNode;academy?:Academy;canSwitch?:boolean;permissions?:string[];name?:string}){
 const pathname=usePathname();const router=useRouter();const[menuOpen,setMenuOpen]=useState(false);const[collapsed,setCollapsed]=useState(false);const[search,setSearch]=useState('');const[groups,setGroups]=useState<Record<string,boolean>>({ACADEMICS:true,'CONTENT & COMMERCE':true,STUDENTS:true,'CONTENT & SYSTEM':true});
 const isActive=(href:string)=>pathname===href||pathname.startsWith(href+'/');
 const [loggingOut,setLoggingOut]=useState(false);
 const [logoutFailed,setLogoutFailed]=useState(false);
 async function logout(){
   if(demoMode){router.push('/login');return;}
   setLoggingOut(true);
   setLogoutFailed(false);
   if(await logoutManager().catch(()=>false)){
     window.location.replace('/login');
     return;
   }
   setLoggingOut(false);
   setLogoutFailed(true);
 }
 const can=(slug:string)=>permissions.includes('*')||permissions.includes(`${slug}.read`);
 const nav= <><div className="brand"><Image src="/logos-svg/mentora-logo-icon.svg" width={40} height={40} alt="Mentora" /><span className="brand-copy"><strong>Mentora<span className="mint-text">.</span></strong><small>MANAGER PORTAL</small></span></div><div className="portal-switch"><strong>MANAGER CONSOLE</strong></div><div className="nav-scroll"><Link onClick={()=>setMenuOpen(false)} href="/dashboard" aria-label="Dashboard" aria-current={isActive('/dashboard')?'page':undefined} className={`nav-link nav-dashboard ${isActive('/dashboard')||pathname==='/'?'active':''}`}><LayoutDashboard size={17}/><span>Dashboard</span></Link>{navigation.map(group=>({...group,items:group.items.filter(item=>can(item.slug))})).filter(group=>group.items.length).map(group=><div className="nav-group" key={group.label}><button aria-label={group.label} aria-expanded={Boolean(groups[group.label])} className="group-toggle" onClick={()=>setGroups(v=>({...v,[group.label]:!v[group.label]}))}><span>{group.label}</span>{groups[group.label]?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button>{groups[group.label]&&group.items.map(item=><Link aria-label={item.title} aria-current={isActive('/'+item.slug)?'page':undefined} title={item.title} key={item.slug} href={'/'+item.slug} onClick={()=>setMenuOpen(false)} className={`nav-link ${isActive('/'+item.slug)?'active':''}`}><span className="nav-dot"/><span>{item.title}</span></Link>)}</div>)}</div><div className="nav-bottom">{canSwitch&&<Link prefetch={false} href="/choose-academy" className="nav-link" aria-label="Switch academy"><Building2 size={16}/><span>Switch academy</span></Link>}{logoutFailed&&<span role="alert">Could not confirm logout. Please retry.</span>}<button disabled={loggingOut} aria-label="Log out" className="nav-link logout" onClick={logout}><LogOut size={16}/><span>Log out</span></button></div></>;
 return <div className="app-root" data-manager-academy={academy?.id}><a href="#manager-content" className="skip-link">Skip to content</a><div className="app-frame"><div className="brand-rail"><div className="rail-icon"><Image src="/logos-svg/mentora-logo-icon.svg" width={36} height={36} alt="Mentora icon"/></div><div className="rail-spark">✳</div></div><aside className={`sidebar  ${collapsed?'slim':''}`}>{nav}</aside>{menuOpen&&<AccessibleDialog label="Manager navigation" onClose={()=>setMenuOpen(false)} className="drawer-dialog"><div className="mobile-nav-panel"><button className="icon-btn" aria-label="Close navigation" onClick={()=>setMenuOpen(false)}><X/></button>{nav}</div></AccessibleDialog>}<main className="app-main"><header className="topbar"><button className="icon-btn mobile-toggle" aria-label="Open navigation" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?<X size={19}/>:<Menu size={19}/>}</button><button className="icon-btn desktop-collapse" aria-label="Toggle sidebar" aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}>{collapsed?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}</button><div className="top-search"><Search size={17}/><input aria-label="Search permitted modules" placeholder="Search a module (e.g. invoices)…" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Escape')setSearch('');if(e.key==='Enter'&&search.trim()){const all=navigation.flatMap(g=>g.items).filter(i=>can(i.slug));const found=all.find(i=>i.title.toLowerCase().includes(search.trim().toLowerCase()));if(found){router.push('/'+found.slug);setSearch('');}}}}/>{search&&<div className="search-suggestions">{navigation.flatMap(g=>g.items).filter(i=>can(i.slug)).filter(i=>i.title.toLowerCase().includes(search.toLowerCase())).slice(0,5).map(i=><button key={i.slug} onClick={()=>{router.push('/'+i.slug);setSearch('');}}>{i.title} <ChevronRight size={13}/></button>)}</div>}</div><div className="header-actions"><span className="language" aria-label="Language: English">ENG</span>{!demoMode&&<Link href="/inbox" aria-label="Inbox" style={{position:"relative"}} className="round-action"><Mail size={17}/><Updates badge/></Link>}<div className="profile-pill"><span className="avatar">{name.trim().charAt(0).toUpperCase()}</span><span><b>{name}</b><small>{academy?.name||'Staff account'}</small></span></div></div></header>{demoMode&&<div className="demo-banner"><Shield size={15}/><strong>DEMO PREVIEW</strong> — Example data and local-only changes. Connect your existing Supabase project to make operations persistent. <span>Not for production.</span></div>}<div id="manager-content" tabIndex={-1}>{children}</div></main></div><div className="footer-note"><Building2 size={13}/> Mentora Management Suite <span>•</span> {demoMode?'Preview environment':academy?.slug||'Connected environment'}</div></div>
}
