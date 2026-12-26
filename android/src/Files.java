package local.nagi.immersao;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.provider.DocumentsContract;
import java.io.*;
import java.util.*;
import java.util.zip.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** User-selected documents only. Media is copied into the app's private store. */
final class Files {
    private final Main app;
    private final File current;
    static final int PICK=61, EXPORT=62, RESTORE=63;
    Files(Main app){ this.app=app; current=app.current; }

    void select(String kind,String work){
        if(app.moving.get())return;
        int code="backup".equals(kind)?EXPORT:"restore".equals(kind)?RESTORE:PICK;
        Intent i=new Intent(code==EXPORT?Intent.ACTION_CREATE_DOCUMENT:Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(code==EXPORT?"application/octet-stream":"*/*");
        if(code==EXPORT)i.putExtra(Intent.EXTRA_TITLE,"Nagi-"+System.currentTimeMillis()+".nagibak");
        if("library".equals(kind))i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
        if("libraryFolder".equals(kind)||"watch".equals(kind))i=new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
            .addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
        app.getSharedPreferences("picker",0).edit().putString("kind",kind).putString("work",work).apply();
        try { app.startActivityForResult(i,code); }
        catch(Exception e){ result("error",new JSONArray(),"O seletor de arquivos não está disponível."); }
    }
    String name(Uri uri)throws IOException{
        try(Cursor c=app.getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
            if(c!=null&&c.moveToFirst()&&c.getString(0)!=null)return c.getString(0);
        }
        throw new IOException("Arquivo sem nome.");
    }
    private static String category(String ext){
        if(ext.matches("pdf|zip|cbz|jpg|jpeg|webp|png"))return "Mangá";
        if(ext.matches("mp4|mkv|webm|m4v|mov"))return "Vídeo";
        if(ext.matches("mp3|ogg|oga|opus|wav|flac|m4a|m4b|aac"))return "Escuta";
        if(ext.matches("epub|txt"))return "Novel";
        if(ext.equals("mokuro"))return "Mokuro";
        if(ext.matches("srt|vtt|ass"))return "Legenda";
        return "";
    }
    void result(String kind,JSONArray data,String message){
        app.moving.set(false);
        String script="filesDone("+JSONObject.quote(kind)+","+JSONObject.quote(data.toString())+","+JSONObject.quote(message)+")";
        app.runOnUiThread(()->app.web.evaluateJavascript(script,null));
    }
    void open(int request,int resultCode,Intent data){
        if(resultCode!=Activity.RESULT_OK||data==null||!app.moving.compareAndSet(false,true))return;
        String kind=app.getSharedPreferences("picker",0).getString("kind","library");
        String work=app.getSharedPreferences("picker",0).getString("work","");
        if("reference".equals(kind)){
            new Thread(()->{
                try(InputStream in=input(data.getData());ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    byte[] bytes=new byte[8192];
                    for(int n;(n=in.read(bytes))>=0;){
                        if(out.size()+n>2*1024*1024)throw new IOException();
                        out.write(bytes,0,n);
                    }
                    result(kind,new JSONArray().put(work).put(out.toString("UTF-8")),"");
                }catch(Exception e){result(kind,new JSONArray().put(work),"Não foi possível ler a legenda. Use um arquivo de até 2 MB.");}
            }).start();
            return;
        }
        app.web.evaluateJavascript("fileProgress()",null);
        new Thread(()->{
            JSONArray added=new JSONArray();
            try{
                if(request==EXPORT){backup(data.getData());result("backup",added,"Cópia de segurança salva.");return;}
                if(request==RESTORE){restore(data.getData());app.finishTransfer("Cópia restaurada.");return;}
                ArrayList<Uri> items=new ArrayList<>();
                if(data.getClipData()!=null){
                    for(int i=0;i<data.getClipData().getItemCount();i++)items.add(data.getClipData().getItemAt(i).getUri());
                }else if(data.getData()!=null)items.add(data.getData());
                if(items.isEmpty())throw new IOException();
                if(kind.equals("watch")){
                    Uri next=items.get(0);
                    app.getContentResolver().takePersistableUriPermission(next,Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    if(!next.toString().equals(picker().getString("tree","")))forget();
                    picker().edit().putString("tree",next.toString()).commit();
                    library(items,true,added);return;
                }
                if(kind.equals("library")||kind.equals("libraryFolder")){
                    library(items,kind.equals("libraryFolder"),added);return;
                }
                if(kind.equals("dictionary")){
                    try(InputStream in=input(items.get(0))){
                        String label=app.lexicon.install(in);
                        result(kind,added,label);return;
                    }
                }
                int skipped=0;
                for(Uri u:items){
                    try{added.put(importOne(u,kind,work));}
                    catch(Exception e){skipped++;}
                }
                if(added.length()==0)throw new IOException("Confira o formato do arquivo e o espaço disponível.");
                result(kind,added,skipped==0?"":skipped+" arquivo(s) incompatível(is) ou indisponível(is).");
            }catch(Exception e){
                result("error",added,e instanceof IOException && e.getMessage()!=null && e.getMessage().length()<120?
                    e.getMessage():"Não foi possível concluir. Confira o arquivo e o espaço disponível.");
            }
        }).start();
    }
    private static String typeOf(String name){
        return category(name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT));
    }
    private String parent(Uri uri){
        if(!DocumentsContract.isDocumentUri(app,uri))return String.valueOf(uri.getAuthority());
        String doc=DocumentsContract.getDocumentId(uri);
        return uri.getAuthority()+"|"+doc.substring(0,doc.lastIndexOf('/')+1);
    }
    // Read the granted directory only. Never request access to the entire device.
    private Map<Uri,String> directory(Uri tree)throws IOException {
        String id=DocumentsContract.getTreeDocumentId(tree);
        Uri children=DocumentsContract.buildChildDocumentsUriUsingTree(tree,id);
        Map<Uri,String> files=new LinkedHashMap<>();
        try(Cursor c=app.getContentResolver().query(children,new String[]{
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE},null,null,null)){
            if(c==null)throw new IOException();
            while(c.moveToNext()){
                String label=c.getString(1);
                if(label==null||DocumentsContract.Document.MIME_TYPE_DIR.equals(c.getString(2)))continue;
                String type=typeOf(label);
                if(!type.isEmpty())
                    files.put(DocumentsContract.buildDocumentUriUsingTree(tree,c.getString(0)),label);
            }
        }
        return files;
    }
    private android.content.SharedPreferences picker(){return app.getSharedPreferences("picker",0);}
    void forget(){
        String old=picker().getString("tree","");
        if(!old.isEmpty())try{
            app.getContentResolver().releasePersistableUriPermission(Uri.parse(old),Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }catch(Exception ignored){}
        picker().edit().remove("tree").apply();
    }
    JSONArray pending(){
        try{return new JSONArray(picker().getString("pending","[]"));}
        catch(JSONException e){return new JSONArray();}
    }
    void revisit(){
        if(!app.moving.compareAndSet(false,true))return;
        new Thread(()->{
            try{
                Uri tree=Uri.parse(picker().getString("tree",""));
                library(new ArrayList<>(Collections.singletonList(tree)),true,new JSONArray());
            }catch(Exception e){result("error",pending(),"Confira o acesso à pasta e selecione novamente se necessário.");}
        }).start();
    }
    private String sourceKey(Uri uri){
        String fingerprint=uri.toString();
        try(Cursor c=app.getContentResolver().query(uri,new String[]{OpenableColumns.SIZE,DocumentsContract.Document.COLUMN_LAST_MODIFIED},null,null,null)){
            if(c!=null&&c.moveToFirst())fingerprint+=":"+c.getLong(0)+":"+c.getLong(1);
        }catch(Exception ignored){}
        return "source-"+UUID.nameUUIDFromBytes(fingerprint.getBytes(UTF_8));
    }
    private void library(ArrayList<Uri> items,boolean folder,JSONArray added)throws Exception {
        Map<Uri,String> files=new LinkedHashMap<>();
        String series="";
        int failed=0,attached=0,missing=0;
        boolean watch=folder&&items.get(0).toString().equals(picker().getString("tree",""));
        if(folder){
            Uri tree=items.get(0);
            files=directory(tree);
            try{series=name(DocumentsContract.buildDocumentUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree)));}
            catch(Exception ignored){}
        }else for(Uri uri:items)try{files.put(uri,name(uri));}catch(Exception e){failed++;}
        Map<String,List<Uri>> subs=new HashMap<>();
        for(Map.Entry<Uri,String> f:files.entrySet())if(typeOf(f.getValue()).equals("Legenda")){
            subs.computeIfAbsent(folder?"":parent(f.getKey()),x->new ArrayList<>()).add(f.getKey());
        }
        for(Map.Entry<Uri,String> f:files.entrySet()){
            Uri uri=f.getKey();
            String label=f.getValue(),type=typeOf(label);
            if(type.equals("Legenda")||type.equals("Mokuro")||type.isEmpty())continue;
            String source=watch?sourceKey(uri):"";
            if(watch){
                String seen=picker().getString(source,"");
                if(!seen.isEmpty()&&new File(current,seen).isFile())continue;
            }
            JSONObject row;
            try{
                row=importOne(uri,"library","",series);
                added.put(row);
            }catch(Exception e){failed++;continue;}
            try{
                if(type.equals("Mangá")){
                    for(Map.Entry<Uri,String> entry:files.entrySet()){
                        if(!entry.getValue().equalsIgnoreCase(label.substring(0,label.lastIndexOf('.'))+".mokuro"))continue;
                        if(!folder&&!parent(uri).equals(parent(entry.getKey())))continue;
                        row.put("mokuro",importOne(entry.getKey(),"mokuro",row.getString("id")).getString("path"));break;
                    }
                }
                if(!type.equals("Vídeo")&&!type.equals("Escuta"))continue;
                java.util.regex.Matcher edition=java.util.regex.Pattern.compile("(?i)\\[(BD|BluRay|WEB(?:-DL)?|TV|DVD)\\]").matcher(label);
                if(edition.find())row.put("edition",edition.group(1).toUpperCase(Locale.ROOT));
                java.util.regex.Matcher absolute=java.util.regex.Pattern.compile("(?i)(?:S\\d+E\\d+|第\\d+話)\\s*[-_ ]?\\[(\\d{1,4})\\]").matcher(label);
                if(absolute.find())row.put("absolute",Integer.parseInt(absolute.group(1)));
                inspect(row);
                List<Uri> siblings=subs.get(folder?"":parent(uri));
                if(siblings==null)continue;
                List<String> names=new ArrayList<>();
                for(Uri u:siblings)names.add(files.get(u));
                JSONArray candidates=new JSONArray();
                for(int n=0;n<names.size();n++){
                    if(SubtitleMatch.rank(label,names.get(n))<0)continue;
                    try{
                        JSONObject sub=importOne(siblings.get(n),"subtitle",row.getString("id"));
                        candidates.put(new JSONObject().put("path",sub.getString("path")).put("name",names.get(n)));
                    }catch(Exception e){missing++;}
                }
                if(candidates.length()==1){row.put("subtitle",candidates.getJSONObject(0).getString("path"));attached++;}
                if(candidates.length()>1){row.put("alternatives",candidates);missing++;}
            }catch(Exception e){missing++;}
            finally{
                android.content.SharedPreferences.Editor edit=picker().edit().putString("pending",added.toString());
                if(watch)edit.putString(source,row.getString("path"));
                edit.commit();
            }
        }
        if(added.length()==0&&watch&&failed==0){result("library",added,"Pasta conferida. Nenhuma obra nova.");return;}
        if(added.length()==0)throw new IOException(folder?"Nenhum vídeo compatível na pasta.":"Selecione a mídia junto com a legenda e confira o espaço disponível.");
        String message=added.length()==1?"1 obra adicionada.":added.length()+" obras adicionadas.";
        if(attached>0)message+=" Legendas vinculadas · "+attached+".";
        if(missing>0)message+=" Confira a legenda de "+missing+" arquivo(s).";
        if(failed>0)message+=" Arquivos indisponíveis · "+failed+".";
        result("library",added,message);
    }
    private void inspect(JSONObject row){
        android.media.MediaExtractor media=new android.media.MediaExtractor();
        try{
            media.setDataSource(new File(current,row.getString("path")).getPath());
            JSONArray tracks=new JSONArray();
            long duration=0;
            for(int i=0;i<media.getTrackCount();i++){
                android.media.MediaFormat format=media.getTrackFormat(i);
                if(format.containsKey("durationUs"))duration=Math.max(duration,format.getLong("durationUs"));
                if(format.getString("mime").startsWith("audio/"))
                    tracks.put(format.containsKey("language")?format.getString("language"):"und");
            }
            row.put("audioLanguages",tracks).put("duration",duration/1000000.0);
        }catch(Exception ignored){}finally{media.release();}
    }
    InputStream input(Uri uri)throws IOException{
        if(uri==null||!"content".equals(uri.getScheme()))throw new IOException("Selecione um documento do aparelho.");
        InputStream in=app.getContentResolver().openInputStream(uri);
        if(in==null)throw new IOException();
        return new BufferedInputStream(in,65536);
    }
    private JSONObject importOne(Uri uri,String kind,String work)throws Exception{
        return importOne(uri,kind,work,"");
    }
    private JSONObject importOne(Uri uri,String kind,String work,String series)throws Exception{
        String label=name(uri);
        int dot=label.lastIndexOf('.');
        if(dot<1)throw new IOException();
        String ext=label.substring(dot+1).toLowerCase(Locale.ROOT),type=category(ext);
        if(type.isEmpty()||kind.equals("subtitle")!=type.equals("Legenda")||
           kind.equals("cover")&&!ext.matches("png|jpe?g|webp")||
           kind.equals("narration")&&!type.equals("Escuta"))throw new IOException();
        String title=label.substring(0,Math.min(dot,240));
        if(kind.equals("library")&&type.equals("Vídeo")&&title.matches("(?iu)(?:第\\d+話|\\d{1,4}|(?:ep?|s\\d+e)\\d+)")){
            String prefix=series.isEmpty()?"Vídeo":series;
            title=prefix+" "+(title.matches("\\d+")?"第"+Integer.parseInt(title)+"話":title);
        }
        SeriesTitle parsed=new SeriesTitle(title,type);
        if(kind.equals("library"))title=parsed.series+parsed.suffix;
        String id=UUID.randomUUID().toString(),path=Main.mediaName(current,title,ext);
        File tmp=new File(current,"import.part"),dst=new File(current,path);
        dst.getParentFile().mkdirs();
        long limit=Math.min(ext.matches("srt|vtt|txt|ass|mokuro")?24L<<20:Long.MAX_VALUE,Math.max(0,current.getUsableSpace()-(32L<<20)));
        try{
            try(InputStream in=input(uri);FileOutputStream out=new FileOutputStream(tmp)){copy(in,out,limit);}
            if(tmp.length()==0)throw new IOException();
            if(ext.matches("cbz|zip|epub")){
                try(ZipFile check=new ZipFile(tmp)){
                    if(ext.equals("epub")){
                        if(check.getEntry("META-INF/container.xml")==null)throw new IOException();
                        Enumeration<? extends ZipEntry> entries=check.entries();
                        while(entries.hasMoreElements()){
                            ZipEntry e=entries.nextElement();
                            if(!e.getName().endsWith(".opf"))continue;
                            ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                            try(InputStream manifest=check.getInputStream(e)){copy(manifest,bytes,4L<<20);}
                            String xml=bytes.toString("UTF-8");
                            if((xml.contains("pre-paginated")||xml.contains("fixed-layout")&&xml.contains("true"))&&!Main.images(check).isEmpty())type="Mangá";
                            break;
                        }
                        if(!type.equals("Mangá")&&tmp.length()>(160L<<20))throw new IOException();
                    }else if(Main.images(check).isEmpty())throw new IOException();
                }
            }
            JSONObject row=new JSONObject().put("id",id).put("path",path).put("title",title)
                .put("kind",type).put("work",work).put("bytes",tmp.length()).put("changed",System.currentTimeMillis());
            if(!tmp.renameTo(dst))throw new IOException();
            return row;
        }finally{tmp.delete();}
    }
    static void copy(InputStream in,OutputStream out,long max)throws IOException{
        byte[] buffer=new byte[131072];
        int n;while((n=in.read(buffer))!=-1){
            if(n>max)throw new IOException("Arquivo grande demais para esse formato.");
            out.write(buffer,0,n);max-=n;
        }
    }
    // Preserve independent mobile settings and originals across desktop collection replacements.
    void keepLibrary(JSONObject state,File stage)throws Exception{
        JSONObject saved=new JSONObject();
        for(String key:new String[]{"prefs","decks","study","markedAt","rich","fragments","edits","sampleEdits","attach","library","stars","marks","mastery","priorities","trash","hiddenDictionaries","paused"})
            if(state.has(key))saved.put(key,state.get(key));
        JSONArray local=state.optJSONArray("library"),works=state.optJSONArray("works");
        Set<String> ids=new HashSet<>();
        if(local!=null)for(int i=0;i<local.length();i++){
            JSONObject row=local.getJSONObject(i);
            ids.add(row.getString("id"));
            retain(stage,row.optString("path"));
        }
        JSONArray resume=new JSONArray();
        if(works!=null)for(int i=0;i<works.length();i++){
            JSONObject row=works.getJSONObject(i);
            if(ids.contains(row.optString("id")))resume.put(row);
        }
        saved.put("works",resume);
        // Preserve media fetched on demand and attached to desktop cards.
        for(String table:new String[]{"edits","sampleEdits"}){
            JSONObject edits=state.optJSONObject(table);
            if(edits==null)continue;
            for(Iterator<String> keys=edits.keys();keys.hasNext();){
                JSONObject row=edits.optJSONObject(keys.next());
                if(row!=null)for(String key:new String[]{"word_audio","voice","image"})retain(stage,row.optString(key));
            }
        }
        JSONObject extra=state.optJSONObject("attach");
        if(extra!=null)for(Iterator<String> keys=extra.keys();keys.hasNext();){
            JSONObject row=extra.getJSONObject(keys.next());
            for(String key:new String[]{"cover","narration","subtitle"})retain(stage,row.optString(key));
        }
        try(FileOutputStream out=new FileOutputStream(new File(stage,"journal"))){
            out.write(saved.toString().getBytes(UTF_8));
        }
    }
    void retain(File stage,String path)throws Exception{
        if(!path.matches(Main.MEDIA))return;
        File source=new File(current,path),target=new File(stage,path);
        if(source.isFile()&&!target.exists()){
            target.getParentFile().mkdirs();
            android.system.Os.link(source.getPath(),target.getPath());
        }
    }
    private static boolean allowed(String p){
        return p.matches(Main.MEDIA)||p.matches("nagi\\.json|journal|personal\\.sqlite|dictionary\\.sqlite|pronunciation\\.sqlite");
    }
    private void pack(ZipOutputStream z,File folder,String prefix)throws Exception{
        File[] list=folder.listFiles();
        if(list==null)return;
        for(File file:list){
            String key=prefix+file.getName();
            if(!file.isFile()||!allowed(key))continue;
            z.putNextEntry(new ZipEntry(key));
            try(InputStream in=new FileInputStream(file)){copy(in,z,file.length());}
            z.closeEntry();
        }
    }
    private void backup(Uri to)throws Exception{
        if(to==null||!"content".equals(to.getScheme()))throw new IOException();
        app.closeResources();
        if(!new File(current,"journal").isFile())app.persist("journal","{}");
        try(OutputStream out=app.getContentResolver().openOutputStream(to,"wt");
            ZipOutputStream z=new ZipOutputStream(new BufferedOutputStream(out,131072))){
            z.setLevel(1);
            pack(z,current,"");pack(z,new File(current,"media"),"media/");
            z.putNextEntry(new ZipEntry("nagi-mobile-backup"));z.write(1);z.closeEntry();
        }
    }
    private void restore(Uri from)throws Exception{
        File stage=new File(app.getFilesDir(),"incoming");
        Main.clear(stage);new File(stage,"media").mkdirs();
        boolean complete=false;
        try{
            try(ZipInputStream in=new ZipInputStream(input(from))){
                ZipEntry entry;
                while((entry=in.getNextEntry())!=null){
                    String key=entry.getName();
                    if("nagi-mobile-backup".equals(key)){complete=in.read()==1 && in.read()==-1;break;}
                    if(!allowed(key))throw new IOException("Selecione um backup .nagibak criado pela Nagi.");
                    File file=new File(stage,key);
                    if(!file.createNewFile())throw new IOException();
                    long available=Math.max(0,stage.getUsableSpace()-(16L<<20));
                    if(key.equals("journal")||key.equals("nagi.json"))available=Math.min(available,128L<<20);
                    try(OutputStream out=new FileOutputStream(file)){copy(in,out,available);}
                    if(key.equals("journal")||key.equals("nagi.json")){
                        JSONObject doc=new JSONObject(new String(java.nio.file.Files.readAllBytes(file.toPath()),UTF_8));
                        for(String table:new String[]{"cards","works","examples","reviews","sessions","library"})
                            if(doc.has(table))doc.getJSONArray(table);
                        if(key.equals("nagi.json")&&!"nagi/1".equals(doc.optString("format")))throw new IOException();
                    }
                }
            }
            if(!complete||(!new File(stage,"journal").isFile()&&!new File(stage,"nagi.json").isFile()))throw new IOException("Backup vazio ou incompleto.");
            app.closeResources();
            File previous=new File(app.getFilesDir(),"previous");Main.clear(previous);
            if(current.exists()&&!current.renameTo(previous))throw new IOException();
            if(!stage.renameTo(current)){previous.renameTo(current);throw new IOException();}
        }finally{Main.clear(stage);}
    }
}
