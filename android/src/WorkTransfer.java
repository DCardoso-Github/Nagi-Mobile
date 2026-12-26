package local.nagi.immersao;

import java.io.*;
import java.util.*;
import java.util.zip.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

/** Add a selection of books without replacing the mobile journal or other media. */
final class WorkTransfer {
    static int install(Main app,File stage)throws Exception{
        JSONObject journal=new JSONObject(app.readState("journal"));
        File manifest=new File(stage,"nagi.json");
        JSONObject pack;
        try(InputStream in=new FileInputStream(manifest);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            Files.copy(in,out,128L<<20);
            pack=new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
        }
        JSONArray rows=pack.getJSONArray("works");
        JSONArray library=journal.optJSONArray("library");
        if(library==null)library=new JSONArray();
        JSONObject attach=journal.optJSONObject("attach");
        if(attach==null)attach=new JSONObject();
        Set<String> known=new HashSet<>();
        for(int i=0;i<library.length();i++){
            JSONObject work=library.getJSONObject(i);
            if(work.optString("path").matches(Main.MEDIA)&&new File(app.current,work.getString("path")).isFile())known.add(work.getString("id"));
        }
        Map<String,String> audio=new HashMap<>();
        Map<String,String> covers=new HashMap<>();
        JSONArray info=pack.optJSONArray("identifications");
        if(info!=null)for(int i=0;i<info.length();i++){
            JSONObject item=info.getJSONObject(i);
            covers.put(item.getString("work"),item.optString("cover",""));
        }
        JSONArray tracks=pack.optJSONArray("narration");
        if(tracks!=null)for(int i=0;i<tracks.length();i++){
            JSONObject t=tracks.getJSONObject(i);
            audio.put(t.getString("work"),t.optString("path"));
        }
        List<File> added=new ArrayList<>();
        boolean done=false;
        int count=0;
        try{
            for(int i=0;i<rows.length();i++){
                JSONObject w=rows.getJSONObject(i);
                String id=w.getString("id"),name=w.getString("title");
                if(!known.add(id)||w.optString("path").isEmpty())continue;
                JSONObject local=new JSONObject().put("id",id).put("kind",w.getString("kind")).put("title",name)
                    .put("position",0).put("changed",0).put("progress","").put("status","Em andamento");
                local.put("path",copy(app,stage,w.getString("path"),name,added));
                JSONObject extra=attach.optJSONObject(id);
                if(extra==null)extra=new JSONObject();
                for(String key:new String[]{"cover","subtitle","narration"}){
                    String p=key.equals("narration")?audio.get(id):w.optString(key);
                    if(key.equals("cover")&&p.isEmpty())p=covers.get(id);
                    if(p!=null&&!p.isEmpty()&&!extra.has(key))extra.put(key,copy(app,stage,p,name+"_"+key,added));
                }
                attach.put(id,extra);library.put(local);count++;
            }
            journal.put("library",library).put("attach",attach);
            app.persist("journal",journal.toString());
            done=true;
            return count;
        }finally{if(!done)for(File f:added)f.delete();}
    }
    private static String copy(Main app,File stage,String entry,String name,List<File> added)throws Exception{
        if(!entry.matches(Main.MEDIA))throw new IOException("Referência de mídia inválida.");
        File from=new File(stage,entry);
        if(!from.isFile())throw new IOException("Arquivo da obra ausente.");
        String path=Main.mediaName(app.current,name,entry.substring(entry.lastIndexOf('.')+1));
        File target=new File(app.current,path);
        android.system.Os.link(from.getPath(),target.getPath());
        added.add(target);
        return path;
    }
    static void send(File current,JSONObject delta,ZipOutputStream zip,Set<String> copied)throws Exception{
        Set<String> selected=new HashSet<>();
        JSONArray ids=delta.optJSONArray("lanWorks");
        if(ids==null)return;
        for(int i=0;i<ids.length();i++)selected.add(ids.getString(i));
        Map<String,String> audio=new HashMap<>();
        JSONArray tracks=delta.optJSONArray("narration");
        if(tracks!=null)for(int i=0;i<tracks.length();i++){
            JSONObject track=tracks.getJSONObject(i);
            audio.put(track.getString("work"),track.getString("path"));
        }
        JSONArray works=delta.getJSONArray("works");
        for(int i=0;i<works.length();i++){
            JSONObject w=works.getJSONObject(i);
            if(!selected.contains(w.getString("id")))continue;
            for(String field:new String[]{"path","subtitle","cover","narration"}){
                String path=field.equals("narration")?audio.get(w.getString("id")):w.optString(field);
                if(path==null||path.isEmpty()||!copied.add(path))continue;
                if(!path.matches(Main.MEDIA))throw new IOException("Formato de arquivo inválido.");
                File file=new File(current,path);
                if(!file.isFile())throw new IOException("O arquivo não está mais neste aparelho.");
                ZipEntry entry=new ZipEntry(path);
                entry.setTime(file.lastModified());
                zip.putNextEntry(entry);
                try(FileInputStream input=new FileInputStream(file)){Pairing.copy(input,zip,file.length());}
                zip.closeEntry();
            }
        }
    }
}
