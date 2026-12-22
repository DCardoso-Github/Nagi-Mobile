package local.nagi.immersao;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.util.AtomicFile;
import org.json.*;
import java.io.*;
import java.util.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** The system picker grants access to just the selected Nagi-Sync tree. */
final class Cloud {
    private final Main app;
    private final SharedPreferences prefs;
    private final ContentResolver resolver;
    private static final int FLAGS=Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final int MAX=16*1024*1024;
    private int remaining;

    Cloud(Main owner){
        app=owner;
        prefs=app.getSharedPreferences("sync",Context.MODE_PRIVATE);
        resolver=app.getContentResolver();
    }
    boolean connected(){return prefs.contains("tree");}
    void pick(boolean create){
        if(app.moving.get())return;
        app.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
            .addFlags(FLAGS|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION|Intent.FLAG_GRANT_PREFIX_URI_PERMISSION),create?43:42);
    }
    private AtomicFile cache(String vault){
        return new AtomicFile(new File(app.getFilesDir(),"peers-"+UUID.fromString(vault)));
    }
    String read(){
        if(!connected())return "[]";
        try{return new String(cache(prefs.getString("vault","")).readFully(),UTF_8);}
        catch(Exception e){return "[]";}
    }
    void disconnect(){
        if(!connected())return;
        try{resolver.releasePersistableUriPermission(Uri.parse(prefs.getString("tree","")),FLAGS);}
        catch(SecurityException ignored){}
        prefs.edit().remove("tree").remove("vault").apply();
    }
    private Map<String,Uri> children(Uri parent)throws IOException{
        Uri list=DocumentsContract.buildChildDocumentsUriUsingTree(parent,DocumentsContract.getDocumentId(parent));
        Map<String,Uri> files=new TreeMap<>();
        try(Cursor rows=resolver.query(list,new String[]{Document.COLUMN_DISPLAY_NAME,Document.COLUMN_DOCUMENT_ID},null,null,null)){
            if(rows==null||rows.getExtras().getBoolean(DocumentsContract.EXTRA_LOADING))throw new IOException("Aguarde a pasta ficar disponível.");
            while(rows.moveToNext()){
                String name=rows.getString(0);
                if(files.put(name,DocumentsContract.buildDocumentUriUsingTree(parent,rows.getString(1)))!=null)
                    throw new IOException("Há arquivos com o mesmo nome na pasta.");
            }
        }
        return files;
    }
    private Map<String,Uri> root(Uri tree)throws IOException{
        return children(DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree)));
    }
    private String text(Uri uri,int max)throws IOException{
        if(uri==null)throw new IOException("Escolha a pasta Nagi-Sync.");
        try(InputStream in=resolver.openInputStream(uri);ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
            if(in==null)throw new IOException();
            byte[] buf=new byte[16384];int n;
            while((n=in.read(buf))!=-1){
                if(bytes.size()+n>max)throw new IOException("Coleção grande demais. Use a transferência pela rede local.");
                bytes.write(buf,0,n);
            }
            return bytes.toString("UTF-8");
        }
    }
    void connect(Intent intent,boolean create){
        if(!app.moving.compareAndSet(false,true))return;
        new Thread(()->{
            Uri tree=intent.getData();
            try{
                if(connected())throw new IOException("Desconecte a pasta atual antes de trocar.");
                Map<String,Uri> base=root(tree);
                if(create){
                    Uri dir=DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));
                    if(!base.isEmpty())throw new IOException();
                    try(Cursor info=resolver.query(dir,new String[]{Document.COLUMN_DISPLAY_NAME},null,null,null)){
                        if(info==null||!info.moveToFirst()||!"Nagi-Sync".equals(info.getString(0)))throw new IOException();
                    }
                    String id=UUID.randomUUID().toString();
                    Uri marker=DocumentsContract.createDocument(resolver,dir,"application/octet-stream","vault.id");
                    if(marker==null)throw new IOException();
                    try(OutputStream out=resolver.openOutputStream(marker,"wt")){
                        if(out==null)throw new IOException();
                        out.write(id.getBytes(UTF_8));
                    }
                    if(!id.equals(text(root(tree).get("vault.id"),64)))throw new IOException();
                }
                if(!base.containsKey("devices")&&(create||base.size()==1&&base.containsKey("vault.id"))){
                    Uri dir=DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));
                    UUID.fromString(text(root(tree).get("vault.id"),64).trim());
                    DocumentsContract.createDocument(resolver,dir,Document.MIME_TYPE_DIR,"devices");
                    base=root(tree);
                }
                String vault=UUID.fromString(text(base.get("vault.id"),64).trim()).toString();
                if(!base.containsKey("devices"))throw new IOException("Sincronize primeiro no computador.");
                resolver.takePersistableUriPermission(tree,FLAGS);
                String key="device-"+vault;
                String device=prefs.getString(key,UUID.randomUUID().toString());
                if(!prefs.edit().putString("tree",tree.toString()).putString("vault",vault).putString(key,device).commit())throw new IOException();
                app.finishTransfer("Pasta conectada. Em Transferir, toque em Sincronizar agora.");
            }catch(Exception e){app.fail(new IOException(create?"Crie e selecione uma pasta vazia chamada Nagi-Sync com permissão de gravação.":"Escolha a pasta Nagi-Sync já sincronizada, com acesso de leitura e gravação."));}
        }).start();
    }
    private JSONObject load(Uri file,String vault,String id)throws Exception{
        String json=text(file,remaining);
        remaining-=json.getBytes(UTF_8).length;
        JSONObject doc=new JSONObject(json);
        if(doc.getInt("version")!=1||!vault.equals(doc.getString("vault"))||!id.equals(doc.getString("device")))throw new IOException("Coleção incompatível.");
        doc.getJSONObject("cards");doc.getJSONObject("examples");doc.getJSONArray("reviews");doc.getJSONArray("works");
        return doc;
    }
    // Android adds new cards and review events. Only the originating device writes this file.
    private static void append(JSONObject doc,JSONObject delta,String device)throws Exception{
        for(String table:new String[]{"cards","examples"}){
            JSONObject rows=doc.getJSONObject(table);
            JSONArray incoming=delta.getJSONArray(table);
            for(int i=0;i<incoming.length();i++){
                JSONObject body=incoming.getJSONObject(i);
                String id=body.getString("id");
                if(!rows.has(id))rows.put(id,new JSONObject().put("clock",new JSONObject().put(device,1)).put("body",body));
                else {
                    JSONObject own=rows.getJSONObject(id), clock=own.getJSONObject("clock");
                    if(clock.length()==1 && clock.has(device) && !own.getJSONObject("body").toString().equals(body.toString())){
                        clock.put(device,clock.getLong(device)+1);
                        own.put("body",body);
                    }
                }
            }
        }
        for(String table:new String[]{"works","reviews"}){
            JSONArray rows=doc.getJSONArray(table),incoming=delta.getJSONArray(table);
            Set<String> ids=new HashSet<>();
            for(int i=0;i<rows.length();i++)ids.add(rows.getJSONObject(i).getString("id"));
            for(int i=0;i<incoming.length();i++){
                JSONObject row=incoming.getJSONObject(i);
                if(ids.add(row.getString("id")))rows.put(row);
            }
        }
    }
    private void publish(Uri dir,String id,Uri old,String json)throws Exception{
        String name=id+".json";
        Uri stage=DocumentsContract.createDocument(resolver,dir,"application/octet-stream",id+"-"+UUID.randomUUID()+".part");
        if(stage==null)throw new IOException("O provedor não permitiu gravar.");
        Uri backup=null;
        try{
            try(OutputStream out=resolver.openOutputStream(stage,"wt")){
                if(out==null)throw new IOException();
                out.write(json.getBytes(UTF_8));
            }
            if(!text(stage,MAX).equals(json))throw new IOException("O envio ainda está incompleto.");
            if(old!=null){
                backup=DocumentsContract.renameDocument(resolver,old,id+".previous");
                if(backup==null)throw new IOException();
            }
            Uri next=DocumentsContract.renameDocument(resolver,stage,name);
            if(next==null)throw new IOException();
            stage=null;
            if(!text(children(dir).get(name),MAX).equals(json))throw new IOException("Aguarde o provedor confirmar o arquivo.");
            if(backup!=null)DocumentsContract.deleteDocument(resolver,backup);
        }catch(Exception error){
            if(backup!=null&&!children(dir).containsKey(name))DocumentsContract.renameDocument(resolver,backup,name);
            throw error;
        }finally{
            if(stage!=null)try{DocumentsContract.deleteDocument(resolver,stage);}catch(Exception ignored){}
        }
    }
    void sync(String delta){
        if(!connected()||!app.moving.compareAndSet(false,true))return;
        new Thread(()->{
            try{
                Uri tree=Uri.parse(prefs.getString("tree",""));
                Map<String,Uri> base=root(tree);
                String vault=prefs.getString("vault",""),id=prefs.getString("device-"+vault,"");
                if(!vault.equals(text(base.get("vault.id"),64).trim())||id.isEmpty())throw new IOException("A pasta escolhida mudou.");
                Uri dir=base.get("devices");
                Map<String,Uri> list=children(dir);
                remaining=MAX;
                JSONArray peers=new JSONArray();
                JSONObject mine=new JSONObject("{\"cards\":{},\"examples\":{},\"works\":[],\"attachments\":[],\"reviews\":[],\"version\":1}");
                mine.put("vault",vault).put("device",id);
                Uri old=list.get(id+".json");
                Uri backup=list.get(id+".previous");
                if(backup!=null){
                    load(backup,vault,id);
                    if(old==null){old=DocumentsContract.renameDocument(resolver,backup,id+".json");if(old==null)throw new IOException();}
                    else{load(old,vault,id);DocumentsContract.deleteDocument(resolver,backup);}
                }
                if(old!=null)mine=load(old,vault,id);
                for(Map.Entry<String,Uri> entry:list.entrySet()){
                    String name=entry.getKey();
                    if(!name.endsWith(".json")||name.equals(id+".json"))continue;
                    String peer=UUID.fromString(name.substring(0,name.length()-5)).toString();
                    peers.put(load(entry.getValue(),vault,peer));
                }
                String before=mine.toString();
                append(mine,new JSONObject(delta),id);
                String json=mine.toString();
                if(json.getBytes(UTF_8).length>MAX)throw new IOException("Use a transferência local para uma coleção deste tamanho.");
                if(!before.equals(json))publish(dir,id,old,json);
                peers.put(mine);
                AtomicFile file=cache(vault);
                FileOutputStream out=file.startWrite();
                try{out.write(peers.toString().getBytes(UTF_8));file.finishWrite(out);}
                catch(IOException error){file.failWrite(out);throw error;}
                app.finishTransfer("Cartões e revisões sincronizados.");
            }catch(Exception e){app.fail(new IOException("Confira a pasta, a permissão de escrita e a sincronização do provedor. Os registros locais foram mantidos."));}
        }).start();
    }
}
