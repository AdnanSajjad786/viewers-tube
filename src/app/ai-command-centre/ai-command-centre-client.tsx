"use client";
import { useEffect,useMemo,useRef,useState } from "react";
import Link from "next/link";
import { AntigravityWorkspace } from "./antigravity-workspace";

type Provider="gemini"|"openai";
type Message={id?:string;role:"user"|"assistant";content:string;attachments?:{id?:string;name:string;type:string;size:number}[]};
type Conversation={id:string;provider:Provider;title:string;profileId:string|null;updatedAt:string};
type ProviderProfile={id:string;provider:Provider;label:string;accountHint:string|null;isDefault:boolean};
type ChatAttachment={name:string;type:string;size:number;data?:string;text?:string};
type Finding={component:string;status:string;detail:string;issues?:string[]};
type ProviderStatus={gemini:boolean;openai:boolean;localDiagnostics:boolean;geminiModel:string;openaiModel:string};
const components=[
  ["website","Website service"],["nextFramework","Next.js framework"],["apiRuntime","API runtime"],
  ["worker","Processing worker"],["workerHeartbeat","Worker heartbeat"],["revive","Revive Adserver"],
  ["reviveDatabase","Revive database container"],["mediamtx","MediaMTX"],
] as const;

function renderInlineMarkdown(value:string){
  const normalized=value.replace(/\\([*_`])/g,"$1");
  return normalized.split(/(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*]+\*)/g).map((part,index)=>{
    if((part.startsWith("**")&&part.endsWith("**"))||(part.startsWith("__")&&part.endsWith("__")))return <strong key={index}>{part.slice(2,-2)}</strong>;
    if(part.startsWith("*")&&part.endsWith("*"))return <em key={index}>{part.slice(1,-1)}</em>;
    if(part.startsWith("`")&&part.endsWith("`"))return <code key={index} className="rounded bg-black/30 px-1 py-0.5">{part.slice(1,-1)}</code>;
    return part;
  });
}
function FormattedMessage({content}:{content:string}){
  return <div className="space-y-2">{content.replace(/\\([*_`])/g,"$1").split(/\r?\n/).map((line,index)=>{
    const heading=line.match(/^(#{1,3})\s+(.+)$/);
    const bullet=line.match(/^\s*[-*]\s+(.+)$/);
    const numbered=line.match(/^\s*\d+[.)]\s+(.+)$/);
    if(!line.trim())return <div key={index} className="h-1"/>;
    if(heading)return <p key={index} className="font-bold text-cyan-100">{renderInlineMarkdown(heading[2])}</p>;
    if(bullet)return <p key={index} className="pl-4 before:mr-2 before:content-['•']">{renderInlineMarkdown(bullet[1])}</p>;
    if(numbered)return <p key={index} className="pl-4">{renderInlineMarkdown(line.trim())}</p>;
    return <p key={index}>{renderInlineMarkdown(line)}</p>;
  })}</div>;
}

export function AICommandCentreClient(){
  const [provider,setProvider]=useState<Provider>("gemini");
  const [status,setStatus]=useState<ProviderStatus|null>(null);
  // Keep each provider's conversation and unsent draft isolated.
  const [messagesByProvider,setMessagesByProvider]=useState<Record<Provider,Message[]>>({gemini:[],openai:[]});
  const [draftsByProvider,setDraftsByProvider]=useState<Record<Provider,string>>({gemini:"",openai:""});
  const [attachments,setAttachments]=useState<ChatAttachment[]>([]);
  const [attachmentBusy,setAttachmentBusy]=useState(false);
  const [conversations,setConversations]=useState<Conversation[]>([]);
  const [profiles,setProfiles]=useState<ProviderProfile[]>([]);
  const [activeConversationId,setActiveConversationId]=useState<string|null>(null);
  const [activeProfileIdByProvider,setActiveProfileIdByProvider]=useState<Record<Provider,string>>({gemini:"",openai:""});
  const fileInputRef=useRef<HTMLInputElement>(null);
  const messages=messagesByProvider[provider];
  const message=draftsByProvider[provider];
  function setMessage(value:string){setDraftsByProvider(current=>({...current,[provider]:value}));}
  function clearCurrentChat(){setMessagesByProvider(current=>({...current,[provider]:[]}));setActiveConversationId(null);setAttachments([]);setError("");}
  async function refreshLists(){
    const r=await fetch("/api/ai-command-centre",{cache:"no-store"});
    const d=await r.json();
    if(!r.ok)throw new Error(d.error||"Could not refresh saved chats.");
    setConversations(Array.isArray(d.conversations)?d.conversations:[]);
    setProfiles(Array.isArray(d.profiles)?d.profiles:[]);
    return d;
  }
  async function openConversation(id:string){
    const r=await fetch(`/api/ai-command-centre?conversationId=${encodeURIComponent(id)}`,{cache:"no-store"});
    const d=await r.json();
    if(!r.ok||!d.conversation)throw new Error(d.error||"Could not open conversation.");
    const item=d.conversation as {id:string;provider:Provider;profileId:string|null;messages:Message[]};
    setProvider(item.provider);setActiveConversationId(item.id);
    setActiveProfileIdByProvider(current=>({...current,[item.provider]:item.profileId||""}));
    setMessagesByProvider(current=>({...current,[item.provider]:item.messages}));
    setAttachments([]);setError("");
  }
  async function switchProvider(next:Provider){
    setProvider(next);setAttachments([]);
    const current=conversations.find(item=>item.provider===next);
    if(current) {
      await openConversation(current.id);
    } else {
      setActiveConversationId(null);setMessagesByProvider(value=>({...value,[next]:[]}));
      const defaultProfile=profiles.find(item=>item.provider===next&&item.isDefault);
      setActiveProfileIdByProvider(value=>({...value,[next]:defaultProfile?.id||""}));
    }
  }
  async function renameConversation(){
    if(!activeConversationId)return;
    const current=conversations.find(item=>item.id===activeConversationId);
    const title=window.prompt("Rename conversation",current?.title||"");
    if(!title?.trim())return;
    const r=await fetch("/api/ai-command-centre",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"conversation-rename",conversationId:activeConversationId,title})});
    const d=await r.json();if(!r.ok)throw new Error(d.error||"Rename failed.");
    await refreshLists();
  }
  async function deleteConversation(){
    if(!activeConversationId||!window.confirm("Delete this saved conversation and its stored B2 attachments? This cannot be undone."))return;
    const r=await fetch("/api/ai-command-centre",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"conversation-delete",conversationId:activeConversationId})});
    const d=await r.json();if(!r.ok)throw new Error(d.error||"Delete failed.");
    setMessagesByProvider(current=>({...current,[provider]:[]}));setActiveConversationId(null);setAttachments([]);await refreshLists();
  }
  async function addProviderProfile(){
    const label=window.prompt(`Name this ${provider==="gemini"?"Gemini":"ChatGPT"} profile`);
    if(!label?.trim())return;
    const accountHint=window.prompt("Optional account email or identifying label (not a password or API key)")||"";
    const r=await fetch("/api/ai-command-centre",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"profile-create",provider,label,accountHint})});
    const d=await r.json();if(!r.ok)throw new Error(d.error||"Profile creation failed.");
    await refreshLists();setActiveProfileIdByProvider(current=>({...current,[provider]:d.profile.id}));
  }
  async function makeProfileDefault(profileId:string){
    const r=await fetch("/api/ai-command-centre",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"profile-default",profileId})});
    const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not set default profile.");
    await refreshLists();
  }
  async function deleteProviderProfile(){
    const profileId=activeProfileIdByProvider[provider];
    if(!profileId||!window.confirm("Remove this saved provider profile label? Existing conversations will be kept."))return;
    const r=await fetch("/api/ai-command-centre",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"profile-delete",profileId})});
    const d=await r.json();if(!r.ok)throw new Error(d.error||"Could not remove profile.");
    setActiveProfileIdByProvider(current=>({...current,[provider]:""}));await refreshLists();
  }
  const [findings,setFindings]=useState<Finding[]>([]);
  const [busy,setBusy]=useState(false);
  const sendLockRef=useRef(false);
  const [scanBusy,setScanBusy]=useState(false);
  const [codeAgentBusy,setCodeAgentBusy]=useState(false);
  const [codeAgentResult,setCodeAgentResult]=useState("");
  const [codeAgentReport,setCodeAgentReport]=useState<Record<string,unknown>|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const ready=provider==="gemini"?status?.gemini:status?.openai;
  const diagnosticText=useMemo(()=>JSON.stringify(findings,null,2),[findings]);
  useEffect(()=>{
    let cancelled=false;
    fetch("/api/ai-command-centre",{cache:"no-store"})
      .then(async r=>{
        const d=await r.json() as ProviderStatus & {error?:string;conversations?:Conversation[];profiles?:ProviderProfile[]};
        if(!r.ok) throw new Error(d.error || "Provider status failed.");
        if(cancelled)return;
        setStatus(d);setConversations(d.conversations||[]);setProfiles(d.profiles||[]);
        const defaultGemini=d.profiles?.find(item=>item.provider==="gemini"&&item.isDefault);
        const defaultOpenAI=d.profiles?.find(item=>item.provider==="openai"&&item.isDefault);
        setActiveProfileIdByProvider({gemini:defaultGemini?.id||"",openai:defaultOpenAI?.id||""});
        const first=d.conversations?.find(item=>item.provider==="gemini");
        if(first){
          const detail=await fetch(`/api/ai-command-centre?conversationId=${encodeURIComponent(first.id)}`,{cache:"no-store"});
          const payload=await detail.json();
          if(detail.ok&&payload.conversation&&!cancelled){setActiveConversationId(first.id);setMessagesByProvider(current=>({...current,gemini:payload.conversation.messages||[]}));setActiveProfileIdByProvider(current=>({...current,gemini:payload.conversation.profileId||current.gemini}));}
        }
      })
      .catch(e=>{
        if(!cancelled) setError(e instanceof Error?e.message:"Provider status failed.");
      });
    return ()=>{cancelled=true;};
  },[]);

  async function scan(){
    setScanBusy(true);setError("");setNotice("");setFindings([]);
    try{
      const result=await Promise.all(components.map(async([component])=>{
        const r=await fetch("/api/ai-command-centre",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"diagnose",component})});
        const d=await r.json();
        return {component,status:r.ok?(d.status||"unknown"):"error",detail:r.ok?(d.detail||"No detail returned."):(d.error||"Diagnostic failed."),issues:Array.isArray(d.issues)?d.issues:[]} as Finding;
      }));
      setFindings(result);setNotice("Diagnostic scan completed. Only the listed local components were checked.");
    }catch(e){setError(e instanceof Error?e.message:"Diagnostic scan failed.");}
    finally{setScanBusy(false);}
  }


  async function runCodeAgent(){
    setCodeAgentBusy(true);setError("");setNotice("");setCodeAgentResult("");
    try{
      const r=await fetch("/api/ai-command-centre",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"code-agent"})
      });
      const d=await r.json();
      if(!r.ok)throw new Error(d.error||"Gemini Code Agent failed.");
      setCodeAgentResult(d.answer||"No analysis returned.");
      setCodeAgentReport(d.report && typeof d.report==="object" ? d.report as Record<string,unknown> : null);
      setNotice(`Gemini Code Agent completed: ${d.report?.filesInspected??0} source files inspected; ${d.report?.summary?.failed??0} checks failed.`);
    }catch(e){
      setError(e instanceof Error?e.message:"Gemini Code Agent failed.");
    }finally{
      setCodeAgentBusy(false);
    }
  }

  async function restart(component:string,label:string){
    if(!window.confirm(`Administrator approval:\n\nRestart ${label} on this local machine?\nIt may briefly interrupt the component. No database migration or production deployment will run.`))return;
    setBusy(true);setError("");setNotice("");
    try{
      const r=await fetch("/api/ai-command-centre",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"repair",component,confirm:"RESTART_LOCAL_COMPONENT"})});
      const d=await r.json();if(!r.ok)throw new Error(d.error||"Restart failed.");
      setNotice(`${label}: ${d.repaired?"restart verified healthy":"restart attempted; verification is not healthy"}. ${d.detail||""}`);
      await scan();
    }catch(e){setError(e instanceof Error?e.message:"Restart failed.");}
    finally{setBusy(false);}
  }

  async function addFiles(fileList:FileList|null){
    if(!fileList?.length)return;
    setError("");setAttachmentBusy(true);
    try{
      const selected=Array.from(fileList);
      if(attachments.length+selected.length>4)throw new Error("Attach up to four files per message.");
      const accepted=new Set(["application/pdf","image/png","image/jpeg","image/webp","image/gif","text/plain","text/markdown","text/csv","application/json"]);
      const next:ChatAttachment[]=[];
      let total=attachments.reduce((sum,file)=>sum+file.size,0);
      for(const file of selected){
        if(!accepted.has(file.type))throw new Error(`${file.name}: unsupported file type. Use PDF, PNG, JPEG, WebP, GIF, TXT, Markdown, CSV or JSON.`);
        const limit=file.type.startsWith("text/")||file.type==="application/json"?1024*1024:8*1024*1024;
        if(file.size===0||file.size>limit)throw new Error(`${file.name}: file is empty or exceeds the ${Math.round(limit/1024/1024)} MB limit.`);
        total+=file.size;
        if(total>12*1024*1024)throw new Error("Combined attachments cannot exceed 12 MB.");
        if(file.type.startsWith("text/")||file.type==="application/json")next.push({name:file.name,type:file.type,size:file.size,text:await file.text()});
        else {
          const bytes=new Uint8Array(await file.arrayBuffer());
          let binary="";
          for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));
          next.push({name:file.name,type:file.type,size:file.size,data:btoa(binary)});
        }
      }
      setAttachments(current=>[...current,...next]);
    }catch(e){setError(e instanceof Error?e.message:"Could not read selected files.");}
    finally{setAttachmentBusy(false);if(fileInputRef.current)fileInputRef.current.value="";}
  }

  async function send(){
    const activeProvider=provider;
    const text=message.trim();
    const files=attachments;
    if((!text&&!files.length) || sendLockRef.current || busy || !ready)return;

    sendLockRef.current=true;
    setBusy(true);
    setError("");

    const prior=messagesByProvider[activeProvider];
    const fileLabels=files.map(file=>({name:file.name,type:file.type,size:file.size}));
    const next=[...prior,{role:"user" as const,content:text || "Please inspect the attached file(s).",attachments:fileLabels}];
    setMessagesByProvider(current=>({...current,[activeProvider]:next}));
    let responseConversationId:string|null=null;

    try{
      const r=await fetch("/api/ai-command-centre",{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          action:"chat",
          provider:activeProvider,
          message:text,
          attachments:files,
          conversationId:activeConversationId,
          profileId:activeProfileIdByProvider[activeProvider] || null,
          history:prior.slice(-8),
          diagnostics:findings.length?diagnosticText:"",
          codeAgentReport:activeProvider==="gemini"?codeAgentReport:null,
          codeAgentAnalysis:activeProvider==="gemini"?codeAgentResult:""
        })
      });
      responseConversationId=r.headers.get("X-Conversation-Id");
      if(responseConversationId)setActiveConversationId(responseConversationId);
      if(!r.ok) {
        const failure=await r.json().catch(()=>({})) as {error?:string};
        throw new Error(failure.error||`AI request failed (HTTP ${r.status}).`);
      }
      if(activeProvider==="gemini") {
        if(!r.body) throw new Error("Gemini did not provide a readable response stream.");
        const reader=r.body.getReader();
        const decoder=new TextDecoder();
        let buffer="";
        let streamedAnswer="";
        let assistantStarted=false;

        const consumeLine=(line:string)=>{
          if(!line.trim()) return;
          const event=JSON.parse(line) as {text?:string;error?:string};
          if(event.error) throw new Error(event.error);
          if(typeof event.text==="string" && event.text) {
            streamedAnswer+=event.text;
            if(!assistantStarted) {
              assistantStarted=true;
              setMessagesByProvider(current=>({
                ...current,
                [activeProvider]:[
                  ...current[activeProvider],
                  {role:"assistant",content:event.text!}
                ]
              }));
            } else {
              setMessagesByProvider(current=>{
                const updated=[...current[activeProvider]];
                const last=updated[updated.length-1];
                if(last?.role==="assistant")
                  updated[updated.length-1]={...last,content:last.content+event.text!};
                else updated.push({role:"assistant",content:event.text!});
                return {...current,[activeProvider]:updated};
              });
            }
          }
        };

        try {
          while(true) {
            const {value,done}=await reader.read();
            if(done) break;
            buffer+=decoder.decode(value,{stream:true});
            const lines=buffer.split("\n");
            buffer=lines.pop()||"";
            for(const line of lines) consumeLine(line.replace(/\r$/, ""));
          }
          buffer+=decoder.decode();
          if(buffer.trim()) consumeLine(buffer.replace(/\r$/, ""));
        } finally {
          reader.releaseLock();
        }
        if(!streamedAnswer.trim()) throw new Error("Gemini completed without returning any text.");
      } else {
        const d=await r.json() as {answer?:string;error?:string};
        if(typeof d.answer!=="string" || !d.answer.trim())
          throw new Error(d.error||"The assistant returned an empty response.");
        setMessagesByProvider(current=>({
          ...current,
          [activeProvider]:[...next,{role:"assistant",content:d.answer!}]
        }));
      }
      setDraftsByProvider(current=>current[activeProvider]===text?({...current,[activeProvider]:""}):current);
      setAttachments(current=>current===files?[]:current);
      if(responseConversationId){
        await refreshLists();
        const detail=await fetch(`/api/ai-command-centre?conversationId=${encodeURIComponent(responseConversationId)}`,{cache:"no-store"});
        const payload=await detail.json();
        if(detail.ok&&payload.conversation)setMessagesByProvider(current=>({...current,[activeProvider]:payload.conversation.messages||[]}));
      }
    }catch(e){
      setError(e instanceof Error?e.message:"AI request failed.");
      const failedId=responseConversationId||activeConversationId;
      if(failedId){
        try {
          await refreshLists();
          const detail=await fetch(`/api/ai-command-centre?conversationId=${encodeURIComponent(failedId)}`,{cache:"no-store"});
          const payload=await detail.json();
          if(detail.ok&&payload.conversation){setActiveConversationId(failedId);setMessagesByProvider(current=>({...current,[activeProvider]:payload.conversation.messages||[]}));}
        } catch { /* Keep the original request error visible. */ }
      } else {
        setMessagesByProvider(current=>({...current,[activeProvider]:prior}));
      }
    }finally{
      sendLockRef.current=false;
      setBusy(false);
    }
  }

  return <main className="min-h-screen bg-[#070b14] px-4 py-8 text-white sm:px-6"><div className="mx-auto max-w-7xl">
    <nav className="flex gap-4 text-sm text-cyan-300"><Link href="/admin">← Admin Dashboard</Link><Link href="/repair-centre">Repair Centre</Link><Link href="/">Viewers Tube</Link></nav>
    <header className="relative mt-8 overflow-hidden rounded-3xl border border-cyan-300/20 bg-[radial-gradient(ellipse_at_15%_0%,#245b8033,transparent_45%),radial-gradient(ellipse_at_90%_30%,#8054d533,transparent_40%),#0c1322] p-6 sm:p-9">
      <div className="pointer-events-none absolute -right-12 -top-24 h-72 w-72 animate-[spin_38s_linear_infinite] rounded-full border border-cyan-200/10 shadow-[0_0_0_25px_#6ed9ff08,0_0_0_55px_#6ed9ff06]"/>
      <p className="text-xs font-bold uppercase tracking-[.28em] text-cyan-200">ADNAN SAJJAD · VIEWERS TUBE ADMIN ENGINEERING</p>
      <h1 className="mt-3 text-3xl font-black sm:text-5xl">AI Command Centre</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-300">Project-aware AI assistance connected to your existing local diagnostics agent. Scan, review evidence and approve allowlisted restarts only when necessary.</p>
      <div className="mt-5 flex flex-wrap gap-2 text-xs"><span className="rounded-full border border-emerald-300/25 bg-emerald-300/10 px-3 py-2 text-emerald-200">Administrator protected</span><span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-cyan-100">Local agent · 8091</span><span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-amber-100">No production deploy / DB migrations</span></div>
    </header>

    <AntigravityWorkspace />


    <section className="mt-6 grid gap-4 md:grid-cols-2">
      <button onClick={()=>void switchProvider("gemini").catch(e=>setError(e.message))} className={`rounded-2xl border p-5 text-left transition hover:-translate-y-1 ${provider==="gemini"?"border-cyan-300/50 bg-cyan-300/[.07]":"border-white/10 bg-white/[.03]"}`}><div className="flex items-center justify-between"><span className="flex items-center gap-3"><b className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-blue-400 via-purple-400 to-amber-300 text-xl text-slate-950">✦</b><span><b className="block">Gemini AI</b><small className="text-slate-400">Google · server API</small></span></span><small className={status?.gemini?"text-emerald-200":"text-amber-200"}>{status?.gemini?"Key detected":"Not configured"}</small></div><p className="mt-4 text-xs text-slate-400">Model: {status?.geminiModel||"Checking…"}</p></button>
      <button onClick={()=>void switchProvider("openai").catch(e=>setError(e.message))} className={`rounded-2xl border p-5 text-left transition hover:-translate-y-1 ${provider==="openai"?"border-emerald-300/50 bg-emerald-300/[.07]":"border-white/10 bg-white/[.03]"}`}><div className="flex items-center justify-between"><span className="flex items-center gap-3"><b className="grid h-11 w-11 place-items-center rounded-xl border border-white/20 bg-white/5 text-xl">◎</b><span><b className="block">ChatGPT AI</b><small className="text-slate-400">Your existing ChatGPT account · Free plan</small></span></span><small className={status?.openai?"text-emerald-200":"text-amber-200"}>Open separately</small></div><p className="mt-4 text-xs text-slate-400">Access: Separate ChatGPT.com session</p></button>
    </section>

    <section className="mt-6 grid gap-5 lg:grid-cols-[.9fr_1.1fr]">
      <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Local diagnostics</h2><p className="mt-1 text-xs text-slate-400">Existing allowlisted agent; no duplicate service.</p></div><div className="flex flex-wrap gap-2">
          <button onClick={()=>void scan()} disabled={scanBusy||codeAgentBusy} className="rounded-lg bg-cyan-300 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50">{scanBusy?"Scanning…":"Run full scan"}</button>
          <button onClick={()=>void runCodeAgent()} disabled={codeAgentBusy||scanBusy||!status?.gemini} className="rounded-lg border border-purple-300/40 bg-purple-300/10 px-4 py-2.5 text-sm font-bold text-purple-100 disabled:opacity-50">{codeAgentBusy?"Gemini analyzing…":"Run Gemini Code Agent"}</button>
        </div></div>
        <div className="mt-4 space-y-2">{components.map(([id,label])=>{const f=findings.find(x=>x.component===id);return <div key={id} className="rounded-xl border border-white/10 bg-black/20 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold">{label}</p><p className="mt-1 text-xs text-slate-400">{f?f.detail:"Not scanned yet"}</p></div><div className="flex items-center gap-2">{f&&<span className={`rounded-full px-2 py-1 text-[11px] ${f.status==="healthy"?"bg-emerald-300/10 text-emerald-200":f.status==="warning"?"bg-amber-300/10 text-amber-200":"bg-rose-300/10 text-rose-200"}`}>{f.status}</span>}{f&&f.status!=="healthy"&&<button disabled={busy||scanBusy} onClick={()=>void restart(id,label)} className="rounded-lg border border-amber-300/30 px-2.5 py-1.5 text-[11px] text-amber-100 disabled:opacity-40">Approve restart</button>}</div></div></div>})}</div>
        {findings.length>0&&<p className="mt-3 text-xs text-slate-500">Results attach to your next AI message. Only the eight currently registered local components were checked.</p>}
        {codeAgentResult&&<div className="mt-4 rounded-xl border border-purple-300/25 bg-purple-300/[.05] p-4">
          <h3 className="mb-2 text-sm font-bold text-purple-100">Gemini Code Agent analysis</h3>
          <pre className="whitespace-pre-wrap text-xs leading-6 text-slate-200">{codeAgentResult}</pre>
        </div>}
      </div>

      <div className="flex min-h-[620px] flex-col rounded-2xl border border-white/10 bg-[#0b1220] p-5 shadow-2xl shadow-black/20"><div className="flex items-center justify-between border-b border-white/10 pb-4"><div><h2 className="text-lg font-bold">{provider==="gemini"?"Gemini Assistant":"ChatGPT Assistant"}</h2><p className="mt-1 text-xs text-slate-400">{provider==="gemini"?"VIEWERS TUBE project context · diagnostics-aware":"Your existing ChatGPT account · separate browser session"}</p></div><div className="flex flex-wrap gap-2"><button onClick={clearCurrentChat} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">+ New chat</button>{activeConversationId&&<><button onClick={()=>void renameConversation().catch(e=>setError(e.message))} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">Rename</button><button onClick={()=>void deleteConversation().catch(e=>setError(e.message))} className="rounded-lg border border-rose-300/20 px-3 py-2 text-xs text-rose-200">Delete</button></>}</div></div>
        <div className="grid gap-2 border-b border-white/10 py-3 sm:grid-cols-2"><label className="text-[11px] text-slate-400">Saved conversations<select value={activeConversationId||""} onChange={e=>{if(e.target.value)void openConversation(e.target.value).catch(err=>setError(err.message));else clearCurrentChat();}} className="mt-1 w-full rounded-lg border border-white/10 bg-black/30 p-2 text-xs text-white"><option value="">New conversation</option>{conversations.filter(item=>item.provider===provider).map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label><div className="text-[11px] text-slate-400">Provider account profile<div className="mt-1 flex gap-2"><select value={activeProfileIdByProvider[provider]} onChange={e=>setActiveProfileIdByProvider(current=>({...current,[provider]:e.target.value}))} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 p-2 text-xs text-white"><option value="">Default profile</option>{profiles.filter(item=>item.provider===provider).map(item=><option key={item.id} value={item.id}>{item.label}{item.isDefault?" · default":""}</option>)}</select><button onClick={()=>void addProviderProfile().catch(e=>setError(e.message))} className="rounded-lg border border-white/15 px-2 text-xs text-slate-200">+ Profile</button>{activeProfileIdByProvider[provider]&&<><button onClick={()=>void makeProfileDefault(activeProfileIdByProvider[provider]).catch(e=>setError(e.message))} className="rounded-lg border border-white/15 px-2 text-xs text-slate-200">Set default</button><button onClick={()=>void deleteProviderProfile().catch(e=>setError(e.message))} className="rounded-lg border border-rose-300/20 px-2 text-xs text-rose-200">Remove</button></>}</div></div></div><p className="text-[10px] text-slate-500">Profiles are saved labels. Gemini requests use the configured server API key; ChatGPT profiles open the separate ChatGPT session and do not connect its private chat history.</p><div className="flex-1 space-y-3 overflow-y-auto py-4">{messages.length===0&&<div className="rounded-xl border border-cyan-300/15 bg-cyan-300/[.04] p-4 text-sm leading-6 text-slate-300">{provider==="gemini"?<><b className="text-cyan-100">Gemini Chat Assistant ready</b><p className="mt-2">Ask general questions, get explanations, write content, brainstorm ideas, or discuss VIEWERS TUBE diagnostics.</p><p className="mt-2 text-xs text-slate-500">Model output is never executed as shell commands.</p></>:<><b className="text-emerald-100">ChatGPT access</b><p className="mt-2">Your ChatGPT account opens separately. Website-based ChatGPT conversations are not connected yet.</p><p className="mt-2 text-xs text-slate-500">You can continue using your Free account through ChatGPT.com.</p></>}</div>}{messages.map((m,i)=><div key={i} className={`max-w-[95%] whitespace-pre-wrap rounded-xl p-4 text-sm leading-6 ${m.role==="user"?"ml-auto bg-cyan-300/10 text-cyan-50":"border border-white/10 bg-white/[.04] text-slate-200"}`}><p className="mb-2 text-[10px] font-bold uppercase text-slate-500">{m.role==="user"?"Administrator":provider==="gemini"?"Gemini":"ChatGPT"}</p>{m.role==="assistant"?<FormattedMessage content={m.content}/>:m.content}{(m.attachments?.length ?? 0)>0&&<div className="mt-3 flex flex-wrap gap-2">{m.attachments?.map((file,index)=><a key={`${file.id||file.name}-${index}`} href={file.id?`/api/ai-command-centre/attachments/${encodeURIComponent(file.id)}`:undefined} target={file.id?"_blank":undefined} rel={file.id?"noopener noreferrer":undefined} className="rounded-lg border border-cyan-300/20 bg-cyan-300/[.06] px-2 py-1 text-[11px] text-cyan-100">📎 {file.name}{file.id?" ↓":""}</a>)}</div>}</div>)}{busy&&<p className="text-xs text-cyan-200">Assistant is working…</p>}</div>
        <div className="border-t border-white/10 pt-4">{!ready&&<p className="mb-3 rounded-lg border border-amber-300/20 bg-amber-300/[.06] p-3 text-xs leading-5 text-amber-100">{provider==="gemini"?"Gemini key is not available to the running web service.":"ChatGPT is opened separately. Your ChatGPT Free account is not connected to this website's AI API."}</p>}{provider==="openai"&&<a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" className="mb-4 inline-flex items-center gap-2 rounded-lg bg-emerald-300 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-200">Open ChatGPT ↗</a>}<textarea disabled={provider==="openai"} value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();void send();}}} rows={4} maxLength={6000} placeholder={provider==="gemini"?"Message Gemini…":"ChatGPT is not connected to this website yet."} className="w-full resize-y rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-300/50"/>{attachments.length>0&&<div className="mt-3 flex flex-wrap gap-2">{attachments.map((file,index)=><span key={`${file.name}-${index}`} className="inline-flex items-center gap-2 rounded-lg border border-cyan-300/20 bg-cyan-300/[.06] px-2.5 py-1.5 text-xs text-cyan-100">📎 {file.name} <button type="button" aria-label={`Remove ${file.name}`} onClick={()=>setAttachments(current=>current.filter((_,i)=>i!==index))} className="text-slate-400 hover:text-white">×</button></span>)}</div>}<input ref={fileInputRef} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.json,application/pdf,image/png,image/jpeg,image/webp,image/gif,text/plain,text/markdown,text/csv,application/json" className="hidden" onChange={e=>void addFiles(e.target.files)}/><div className="mt-3 flex items-center justify-between gap-3">{provider==="gemini"?<div className="flex flex-wrap items-center gap-3"><small className="text-slate-500">Enter to send · Shift+Enter for new line</small><button type="button" onClick={()=>fileInputRef.current?.click()} disabled={busy||attachmentBusy} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-200 disabled:opacity-40">{attachmentBusy?"Reading files…":"📎 Attach files"}</button><small className="text-slate-500">Up to 4 files · 12 MB total</small></div>:<small className="text-slate-500">ChatGPT opens in a separate browser tab</small>}{provider==="gemini"&&<button onClick={()=>void send()} disabled={busy||(!message.trim()&&!attachments.length)||!ready||attachmentBusy} className="rounded-lg bg-gradient-to-r from-cyan-300 to-blue-300 px-5 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-40">Send message</button>}</div></div>
      </div>
    </section>
    {error&&<p role="alert" className="mt-5 rounded-xl border border-rose-300/25 bg-rose-300/[.06] p-4 text-sm text-rose-100">{error}</p>}{notice&&<p role="status" className="mt-5 rounded-xl border border-emerald-300/25 bg-emerald-300/[.06] p-4 text-sm text-emerald-100">{notice}</p>}
    <footer className="mt-8 border-t border-white/10 pt-5 text-xs leading-6 text-slate-500">Administrator-only · HMAC-authenticated localhost agent · allowlisted restarts · explicit approval · no direct shell execution · no production deploy · no database migrations. Designed, implemented & created by Adnan Sajjad · <a href="https://linktr.ee/adnansajjad786" target="_blank" rel="noopener noreferrer">Linktree</a>.</footer>
  </div></main>;
}
