/// <reference types="vite/client" />
interface Window {
  pbc: {
    chooseProject():Promise<string|null>; createProject(name:string):Promise<string|null>;
    listFiles(project:string):Promise<{path:string;size:number}[]>; readFile(project:string,file:string):Promise<string>;
    writeFile(project:string,file:string,content:string):Promise<boolean>; exportProject(project:string):Promise<string|null>;
    checkCommand(command:string):Promise<{available:boolean;path:string}>; runEngine(engine:string,args:string[],cwd:string):Promise<any>;
    openPath(path:string):Promise<string>; ollamaModels():Promise<{name:string}[]>; chat(config:any,messages:any[]):Promise<string>;
    analyzeProject(project:string):Promise<any>; startPreview(project:string):Promise<{url:string|null;message:string}>;
    runTask(engine:string,task:string,cwd:string,approvedPlan:string,providerConfig:any,reviewModels:Record<string,string>):Promise<any>; openExternal(url:string):Promise<any>;
    onEngineOutput(callback:(data:string)=>void):void;
    checkIntegration(id:string):Promise<any>; runBlaDoctor():Promise<any>;
    importSkill(project:string,id:string):Promise<any>; importArtexReport():Promise<any|null>;
    listStylesheets(project:string):Promise<string[]>; readStylesheet(project:string,file:string):Promise<string>;
    saveStylesheet(project:string,file:string,css:string):Promise<any>; undoStylesheet(project:string,file:string):Promise<any>;
    listComponents(project:string):Promise<{components:{name:string;file:string;kind:string}[];note:string}>;
    frameworkIndex(project:string):Promise<{entries:any[];trees:{file:string;framework:string;parser:string;diagnostics:any[];nodes:any[];note:string}[];filesScanned:number;summary:{elements:number;editable:number;duplicates:number;astFiles:number;parseErrors:number};note:string}>;
    mapDomSource(project:string,descriptor:any):Promise<{matches:{file:string;line:number;snippet:string}[];note:string}>;
    findSourceText(project:string,text:string):Promise<{matches:{file:string;occurrences:number;editable:boolean}[];message:string}>;
    replaceSourceText(project:string,file:string,oldText:string,newText:string):Promise<any>;
    undoSourceText(project:string,file:string):Promise<any>;
    persistHtmlReorder(project:string,draggedId:string,targetId:string,after:boolean):Promise<{saved:boolean;file?:string;message:string}>;
    previewConditionalBranchMove(project:string,draggedId:string,targetId:string,after:boolean):Promise<{ok:boolean;file?:string;sourceHash?:string;framework?:string;parser?:string;fromContext?:string;toContext?:string;block?:string;movedSource?:string;beforePreview?:string;afterPreview?:string;warning?:string;message:string}>;
    applyConditionalBranchMove(project:string,file:string,draggedId:string,targetId:string,after:boolean,sourceHash:string,approved:boolean):Promise<{saved:boolean;file?:string;message:string}>;
    updateElementAttribute(project:string,id:string,name:string,value:string):Promise<{saved:boolean;file:string;message:string}>;
    updateDynamicElementAttribute(project:string,id:string,name:string,expression:string,framework?:string):Promise<{saved:boolean;file:string;message:string}>;
    runPlanningWorkflow(config:any,project:string,task:string,models?:Record<string,string>):Promise<{workflowId:string;results:{role:string;output:string}[];note:string}>;
    runDeepAgent(project:string,task:string,plan:string,config:any):Promise<any>;
    getWorkflowMemory(project:string):Promise<any[]>;
    runReaAnalysis(project:string,target:string):Promise<any>;
    runBla(project:string,action:string,target:string,approved?:boolean):Promise<any>;
    connectArtex(url:string):Promise<any>;
    listMonitors():Promise<any[]>; addMonitor(url:string,interval:number):Promise<any>; removeMonitor(id:string):Promise<any[]>; toggleMonitor(id:string,enabled:boolean):Promise<any[]>; checkMonitor(id:string):Promise<any>;
    deployProject(project:string,provider:string):Promise<any>;
    onMonitorEvent(callback:(event:any)=>void):void;
    dependencyStatus():Promise<any>; installDependency(id:string):Promise<any>; openDependencyManual(id:string):Promise<any>;
    intelligenceStatus():Promise<any>; intelligenceModels():Promise<any>;
    saveModelProfile(profile:any,apiKey?:string):Promise<any>; removeModelProfile(id:string):Promise<any>;
    assignModelToRole(role:string,id:string|null):Promise<any>; createIntelligenceTask(input:any):Promise<any>;
    transitionIntelligenceTask(id:string,state:string,patch?:any):Promise<any>; intelligenceEvents():Promise<any[]>;
    onIntelligenceEvent(callback:(event:any)=>void):void;
    optionalIntegrationStatus():Promise<any>;
    writeEgmArtifact(project:string,file:string,content:string):Promise<string>;
    runEgmReview(project:string,document:string,harnessCommand?:string,args?:string[]):Promise<any>;
    launchDeepSeekHarness(project:string,command?:string,args?:string[]):Promise<any>;
    runHereticExperiment(project:string,model:string,outputDir?:string,approved?:boolean,args?:string[]):Promise<any>;
  }
}
