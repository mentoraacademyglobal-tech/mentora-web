import Moderation from "@/components/Moderation";
import Inbox from "@/components/Inbox";
import Marking from '@/components/Marking';
import Attendance from '@/components/Attendance';
import {canAccess,canReviewPayment} from '@/lib/permissions';
import {demoMode} from '@/lib/demo';
import { managerForRender, requireModulePage } from '@/lib/managerPage';
import '../../class-workspace.css';
import '../../student-workspace.css';
import Dashboard from '@/components/Dashboard';
import ClassWorkspace from '@/components/ClassWorkspace';
import StudentWorkspace from '@/components/StudentWorkspace';
import SettingsWorkspace from '@/components/SettingsWorkspace';
import ModuleView from '@/components/ModuleView';
import {moduleBySlug} from '@/lib/modules';
import {notFound} from 'next/navigation';

export default async function ManagerPage({params}:{params:Promise<{slug?:string[]}>}) {
 const {slug}=await params;
 if(slug?.length===1 && slug[0]==='inbox' && !demoMode){
   const auth=await managerForRender();
   if(!auth.authorized)notFound();
   return <Inbox key={auth.organisationId}/>;
 }
 if(!slug?.length || slug[0]==='dashboard')return <Dashboard/>;
 if(slug[0]==='marking' && slug.length===2){
   const {canWrite}=await requireModulePage('assessments');
   if(!canWrite || demoMode)notFound();
   return <Marking key={slug[1]} assignment={slug[1]}/>;
 }
 if(slug[0]==='settings' && slug.length===1) {
   await requireModulePage('settings');
   return <SettingsWorkspace/>;
 }
 if(slug[0]==='classroom' && slug.length===2) {
   const {canWrite}=await requireModulePage('courses');
   const role=demoMode?'admin':(await managerForRender()).role;
   return <ClassWorkspace id={slug[1]} canEdit={canWrite} canEnrol={canAccess(role,'enrollments','write')}
     canUpload={canAccess(role,'resources','write')} canRecord={canAccess(role,'recordings','write')}/>;
 }
 if(['student','students'].includes(slug[0]) && slug.length===2) {
   await requireModulePage('students');
   return <StudentWorkspace id={slug[1]}/>;
 }
 if(slug.length!==1 || !Object.hasOwn(moduleBySlug,slug[0]))notFound();
 const mod=moduleBySlug[slug[0]];
 const {canWrite}=await requireModulePage(mod.slug);
 if(mod.slug==='forum' && !demoMode){
   const auth=await managerForRender();
   if(!canWrite)notFound();
   return <Moderation key={auth.organisationId} canReply={auth.role!=='content_manager'}/>;
 }
 if(mod.slug==='attendance' && !demoMode)return <Attendance canWrite={canWrite}/>;
 const canReview=Boolean(mod.approval) && (demoMode || canReviewPayment((await managerForRender()).role));
 return <ModuleView canReview={canReview} key={mod.slug} mod={mod} canWrite={canWrite}/>;
}
