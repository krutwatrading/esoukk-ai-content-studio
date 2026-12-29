import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,rm,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import ffmpeg from "@ffmpeg-installer/ffmpeg";

async function processVideo(source:string,replacement:string|undefined,build:(sourcePath:string,out:string,editPath:string)=>string[]){
  if(!ffmpeg)throw new Error("FFmpeg is unavailable.");
  const dir=await mkdtemp(join(tmpdir(),"esoukk-section-"));
  try{
    const input=join(dir,"source.mp4"),edit=join(dir,"edit.mp4"),out=join(dir,"result.mp4");
    async function copy(url:string,path:string){
      const response=await fetch(url,{cache:"no-store"});
      if(!response.ok)throw new Error("Video input could not be retrieved.");
      await writeFile(path,Buffer.from(await response.arrayBuffer()));
    }
    await copy(source,input);
    if(replacement)await copy(replacement,edit);
    await promisify(execFile)(ffmpeg.path,["-nostdin","-hide_banner","-loglevel","error","-y",...build(input,out,edit)],{timeout:80000});
    return await readFile(out);
  }finally{await rm(dir,{recursive:true,force:true})}
}

export function cutSection(source:string,start:number,end:number){
  return processVideo(source,undefined,(input,out)=>["-ss",String(start),"-i",input,"-t",String(end-start),"-map","0:v:0","-an","-c:v","libx264","-pix_fmt","yuv420p","-preset","veryfast","-movflags","+faststart",out]);
}

export function replaceSection(source:string,replacement:string,start:number,end:number){
  const length=end-start;
  const filter=`[1:v][0:v]scale2ref[scaled][base];[scaled]setsar=1,tpad=stop_mode=clone:stop_duration=${length},trim=duration=${length},setpts=PTS-STARTPTS+${start}/TB[patch];[base][patch]overlay=enable='gte(t,${start})*lt(t,${end})':eof_action=pass:repeatlast=0[v]`;
  return processVideo(source,replacement,(input,out,edit)=>["-i",input,"-i",edit,"-filter_complex",filter,"-map","[v]","-map","0:a?","-c:a","copy","-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-movflags","+faststart",out]);
}
