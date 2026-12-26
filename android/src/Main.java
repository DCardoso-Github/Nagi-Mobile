package local.nagi.immersao;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.graphics.*;
import android.graphics.pdf.PdfRenderer;
import android.os.*;
import android.util.AtomicFile;
import android.view.*;
import android.webkit.*;
import org.json.*;
import java.io.*;
import java.net.URLConnection;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.*;

public final class Main extends Activity implements Pairing.Device {
    static final String HOME="https://nagi.invalid/";
    static final String MEDIA="media/[\\p{L}\\p{M}\\p{N}_-]+\\.[a-zA-Z0-9]{1,6}";
    WebView web;
    File current;
    SQLiteDatabase dict,voice;
    Updates updates;
    Cloud cloud;
    Drive drive;
    Files files;
    Lexicon lexicon;
    Speech speech;
    AtomicBoolean moving=new AtomicBoolean();
    final SubtitleReference subtitles=new SubtitleReference(this);
    String notice="";
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        current=new File(getFilesDir(),"collection");
        File backup=new File(getFilesDir(),"previous");
        if(!current.exists() && backup.exists())backup.renameTo(current);
        web=new WebView(this);
        // Padding on a WebView does not constrain its compositor or fixed-position HTML.
        android.widget.FrameLayout safe=new android.widget.FrameLayout(this);
        safe.addView(web,new android.widget.FrameLayout.LayoutParams(-1,-1));
        if(Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
        safe.setOnApplyWindowInsetsListener((view,ins)->{
            if(Build.VERSION.SDK_INT>=30){
                android.graphics.Insets bars=ins.getInsets(WindowInsets.Type.systemBars()|
                    WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return WindowInsets.CONSUMED;
            }
            view.setPadding(ins.getSystemWindowInsetLeft(),ins.getSystemWindowInsetTop(),
                ins.getSystemWindowInsetRight(),ins.getSystemWindowInsetBottom());
            return ins.consumeSystemWindowInsets();
        });
        setContentView(safe);
        safe.requestApplyInsets();
        WebSettings s=web.getSettings();
        s.setDomStorageEnabled(true);
        s.setJavaScriptEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setMediaPlaybackRequiresUserGesture(false);
        updates=new Updates(this);
        cloud=new Cloud(this);
        drive=new Drive(this);
        files=new Files(this);
        lexicon=new Lexicon(this);
        speech=new Speech(this);
        web.addJavascriptInterface(new Bridge(),"Nagi");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r){
                try{
                    if(!r.getUrl().toString().startsWith(HOME))throw new IOException();
                    String path=r.getUrl().getPath().substring(1);
                    if(path.equals("tmdb.svg"))return new WebResourceResponse("image/svg+xml","utf-8",getAssets().open(path));
                    if(path.matches("(manrope|inter)\\.woff2"))return new WebResourceResponse("font/woff2",null,getAssets().open(path));
                    if(path.equals("catalog-search")) {
                        if(!getSharedPreferences("picker",0).getBoolean("catalogue",true))throw new IOException();
                        return bytes("application/json",drive.searchCatalog(r.getUrl().getQueryParameter("provider"),r.getUrl().getQueryParameter("title"),r.getUrl().getQueryParameter("kind")).toString().getBytes(StandardCharsets.UTF_8));
                    }
                    if(path.equals("catalog-cover") && getSharedPreferences("picker",0).getBoolean("catalogue",true))
                        return bytes("image/jpeg",SeriesTitle.poster(r.getUrl().getQueryParameter("src"),getCacheDir()));
                    if(path.equals("levels.json"))return bytes("application/json",lexicon.levels().getBytes(StandardCharsets.UTF_8));
                    if(path.equals("notices.txt"))return new WebResourceResponse("text/plain","utf-8",getAssets().open(path));
                    if(path.matches("(index\\.html|app\\.js|app\\.css|logo\\.png)"))
                        return new WebResourceResponse(mime(path),path.endsWith(".png")?null:"utf-8",getAssets().open(path));
                    if(path.matches(MEDIA)||path.equals("nagi.json")){
                        if(path.equals("nagi.json")&&!new File(current,path).exists())return bytes("application/json","{}".getBytes());
                        return stream(new File(current,path),r.getRequestHeaders().get("Range"));
                    }
                    if(path.matches("page/\\d+/media/[\\p{L}\\p{M}\\p{N}_-]+\\.(zip|cbz|pdf|epub)")){
                        String[] a=path.split("/",3);
                        return page(a[2],Integer.parseInt(a[1]));
                    }
                }catch(Exception ignored){}
                return new WebResourceResponse("text/plain","utf-8",404,"Missing",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
            }
        });
        web.loadUrl(HOME+"index.html");
        updates.schedule();
    }
    static synchronized String mediaName(File folder,String label,String ext)throws IOException{
        File dir=new File(folder,"media");dir.mkdirs();
        String base=label.replaceAll("[^\\p{L}\\p{M}\\p{N}]+","_").replaceAll("^_+|_+$","");
        if(base.isEmpty())base="Nagi";
        if(base.codePointCount(0,base.length())>56)base=base.substring(0,base.offsetByCodePoints(0,56));
        for(int n=1;n<=10000;n++){
            String filename=base+(n==1?"":"_"+n)+"."+ext;
            if(!new File(dir,filename).exists())return "media/"+filename;
        }
        throw new IOException();
    }
    static String mime(String file){
        String ext=file.substring(file.lastIndexOf('.')+1);
        switch(ext){
            case "js":return "text/javascript";case "json":return "application/json";case "css":return "text/css";case "html":return "text/html";
            case "mov":return "video/quicktime";case "m4v":case "mp4":return "video/mp4";case "wav":return "audio/wav";case "aac":return "audio/aac";
            case "avif":return "image/avif";case "webp":return "image/webp";
            case "mkv":return "video/x-matroska";case "webm":return "video/webm";case "m4a":case "m4b":return "audio/mp4";
            case "opus":case "oga":return "audio/ogg";case "mp3":return "audio/mpeg";case "srt":case "vtt":return "text/plain";
            default:String type=URLConnection.guessContentTypeFromName(file);return type==null?"application/octet-stream":type;
        }
    }
    static WebResourceResponse bytes(String type,byte[] b){return new WebResourceResponse(type,null,new ByteArrayInputStream(b));}
    static WebResourceResponse stream(File file,String range)throws Exception{
        long start=0,end=file.length()-1; boolean partial=range!=null&&range.matches("bytes=\\d+-\\d*");
        if(partial){
            String[] a=range.substring(6).split("-");
            start=Long.parseLong(a[0]);if(a.length>1)end=Math.min(end,Long.parseLong(a[1]));
            if(start>end)throw new IOException();
        }
        Map<String,String> h=new HashMap<>();
        h.put("Accept-Ranges","bytes");h.put("Content-Length",""+(end-start+1));h.put("Cache-Control","no-store");
        if(partial)h.put("Content-Range","bytes "+start+"-"+end+"/"+file.length());
        FileInputStream f=new FileInputStream(file); f.getChannel().position(start);
        final long length=end-start+1;
        return new WebResourceResponse(mime(file.getName()),null,partial?206:200,partial?"Partial Content":"OK",h,new FilterInputStream(f){
            long left=length;
            public int read(byte[] b,int off,int n)throws IOException{
                if(left<=0)return -1;int count=super.read(b,off,(int)Math.min(left,n));if(count>0)left-=count;return count;
            }
            public int read()throws IOException{if(left<=0)return -1;left--;return super.read();}
        });
    }
    static List<String> images(ZipFile z){
        List<String> names=new ArrayList<>();
        Enumeration<? extends ZipEntry> list=z.entries();
        while(list.hasMoreElements()){
            String n=list.nextElement().getName();
            if(!n.startsWith("__MACOSX/")&&n.matches("(?i).*\\.(jpg|jpeg|png|webp)"))names.add(n);
        }
        names.sort((a,b)->a.length()==b.length()?a.compareToIgnoreCase(b):Integer.compare(a.length(),b.length()));
        return names;
    }
    WebResourceResponse page(String path,int i)throws Exception{
        File file=new File(current,path);
        if(path.endsWith(".pdf")){
            try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY);
                PdfRenderer pdf=new PdfRenderer(fd);PdfRenderer.Page pg=pdf.openPage(i)){
                double scale=1920.0/Math.max(pg.getWidth(),pg.getHeight());
                Bitmap b=Bitmap.createBitmap(Math.max(1,(int)(scale*pg.getWidth())),Math.max(1,(int)(scale*pg.getHeight())),Bitmap.Config.ARGB_8888);
                b.eraseColor(Color.WHITE);pg.render(b,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                ByteArrayOutputStream out=new ByteArrayOutputStream();b.compress(Bitmap.CompressFormat.JPEG,90,out);b.recycle();
                return bytes("image/jpeg",out.toByteArray());
            }
        }
        try(ZipFile z=new ZipFile(file)){
            String name=images(z).get(i);ZipEntry e=z.getEntry(name);
            if(e.getSize()>32*1024*1024)throw new IOException();
            ByteArrayOutputStream out=new ByteArrayOutputStream();Pairing.copy(z.getInputStream(e),out,e.getSize());
            return bytes(mime(name),out.toByteArray());
        }
    }
    static SQLiteDatabase resource(File file){
        SQLiteDatabase db=SQLiteDatabase.openDatabase(file.getPath(),null,SQLiteDatabase.OPEN_READONLY|SQLiteDatabase.NO_LOCALIZED_COLLATORS);
        try{db.execSQL("PRAGMA trusted_schema=OFF");}catch(Exception ignored){}
        return db;
    }
    synchronized void closeResources(){
        if(dict!=null){dict.close();dict=null;}
        if(voice!=null){voice.close();voice=null;}
    }
    synchronized String pronounce(String term,String reading){
        if(term.isEmpty()||term.length()>180||!new File(current,"pronunciation.sqlite").isFile())return "";
        try{
            if(voice==null)voice=resource(new File(current,"pronunciation.sqlite"));
            String sql="SELECT a.data FROM entries e JOIN android a ON a.source=e.source AND a.file=e.file WHERE e.expression=? AND (e.reading=? OR ?='') AND length(a.data) BETWEEN 80 AND 1000000 LIMIT 1";
            try(Cursor c=voice.rawQuery(sql,new String[]{term,reading,reading})){
                if(c.moveToFirst()){
                    byte[] data=c.getBlob(0);
                    String type=data[0]=='O'&&data[1]=='g'?"ogg":"mpeg";
                    return "data:audio/"+type+";base64,"+android.util.Base64.encodeToString(data,android.util.Base64.NO_WRAP);
                }
            }
        }catch(Exception ignored){}
        return "";
    }
    class Bridge{
        @JavascriptInterface public void readBubbles(String jpeg,int ticket){PageText.run(Main.this,jpeg,ticket);}
        @JavascriptInterface public long freeBytes(){return getFilesDir().getUsableSpace();}
        @JavascriptInterface public boolean conserving(){
            android.os.PowerManager power=(android.os.PowerManager)getSystemService(POWER_SERVICE);
            return power!=null&&power.isPowerSaveMode();
        }
        @JavascriptInterface public boolean hasFolder(){return !getSharedPreferences("picker",0).getString("tree","").isEmpty();}
        @JavascriptInterface public void checkFolder(){files.revisit();}
        @JavascriptInterface public void forgetFolder(){files.forget();}
        @JavascriptInterface public String pendingFiles(){return files.pending().toString();}
        @JavascriptInterface public void acceptedFiles(){getSharedPreferences("picker",0).edit().remove("pending").commit();}
        @JavascriptInterface public void subtitleAnalysis(String src,int track,int ticket){
            subtitles.start(src,track,ticket);
        }
        @JavascriptInterface public void cancelAnalysis(){subtitles.cancel();}
        @JavascriptInterface public void systemBars(boolean dark){runOnUiThread(()->{
            int color=dark?0xff171720:Color.WHITE;
            ((View)web.getParent()).setBackgroundColor(color);
            if(Build.VERSION.SDK_INT>=30){
                WindowInsetsController c=getWindow().getInsetsController();
                int light=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                if(c!=null)c.setSystemBarsAppearance(dark?0:light,light);
            }else{
                getWindow().setStatusBarColor(color);getWindow().setNavigationBarColor(color);
                getWindow().getDecorView().setSystemUiVisibility(dark?0:View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            }
        });}
        @JavascriptInterface public void setCatalogue(boolean enable){getSharedPreferences("picker",0).edit().putBoolean("catalogue",enable).apply();}
        @JavascriptInterface public boolean tmdbReady(){return drive.hasTmdb();}
        @JavascriptInterface public void tmdbSettings(){
            runOnUiThread(()->{
                try{startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse("https://www.themoviedb.org/settings/api")));}
                catch(Exception e){fail(new IOException("Abra themoviedb.org/settings/api em seu navegador."));}
            });
        }
        @JavascriptInterface public boolean catalogue(){return getSharedPreferences("picker",0).getBoolean("catalogue",true);}
        @JavascriptInterface public void selectFile(String kind,String work){
            runOnUiThread(()->files.select(kind,work));
        }
        @JavascriptInterface public String removedDictionaries(){return lexicon.removed().toString();}
        @JavascriptInterface public String dictionaries(){return lexicon.list();}
        @JavascriptInterface public String defaultHiddenDictionaries(){
            File bundled=new File(current,"dictionary.sqlite");
            JSONArray disabled=new JSONArray();
            if(bundled.isFile())try(SQLiteDatabase db=resource(bundled);
                    Cursor cursor=db.rawQuery("SELECT title FROM preferences WHERE enabled=0",null)){
                while(cursor.moveToNext())disabled.put(cursor.getString(0));
            }catch(Exception legacy){}
            return disabled.toString();
        }
        @JavascriptInterface public boolean saveDictionaryOrder(String names){
            try{
                JSONArray order=new JSONArray(names);
                if(order.length()>4096)return false;
                for(int i=0;i<order.length();i++)if(order.getString(i).length()>300)return false;
                persist("drive-order",new JSONObject().put("order",order).toString());
                return true;
            }catch(Exception e){return false;}
        }
        @JavascriptInterface public void speak(String text,float rate){runOnUiThread(()->speech.read(text,rate));}
        @JavascriptInterface public void silence(){runOnUiThread(()->speech.stop());}
        @JavascriptInterface public boolean bundled(){return new File(current,"dictionary.sqlite").exists();}

        @JavascriptInterface public String updateMessage(){return updates.message;}
        @JavascriptInterface public boolean updateReady(){return updates.ready;}
        @JavascriptInterface public boolean automatic(){return updates.enabled();}
        @JavascriptInterface public void toggleAutomatic(boolean on){updates.prefs.edit().putBoolean("automatic",on).apply();if(on)updates.schedule();}
        @JavascriptInterface public void checkUpdate(boolean install){updates.run(install,false);}
        @JavascriptInterface public String version(){
            try{return getPackageManager().getPackageInfo(getPackageName(),0).versionName;}
            catch(Exception ex){return "";}
        }
        @JavascriptInterface public String pronunciation(String term,String reading){return pronounce(term,reading);}
        @JavascriptInterface public boolean hasVoice(){return new File(current,"pronunciation.sqlite").isFile();}
        @JavascriptInterface public void drive(int id,String data){drive.request(id,data);}
        @JavascriptInterface public String driveStatus(){try{return drive.status().toString();}catch(Exception e){return "{}";}}
        @JavascriptInterface public String driveData(){return readState("drive-cache");}
        @JavascriptInterface public void verifyMicrosoft(){runOnUiThread(()->startActivity(new Intent(Intent.ACTION_VIEW,android.net.Uri.parse("https://microsoft.com/devicelogin"))));}
        @JavascriptInterface public void pickCloud(){runOnUiThread(()->cloud.pick(false));}
        @JavascriptInterface public boolean connected(){return cloud.connected();}
        @JavascriptInterface public void disconnect(){if(!moving.get())cloud.disconnect();}
        @JavascriptInterface public String cloudData(){return cloud.read();}
        @JavascriptInterface public void newCloud(){runOnUiThread(()->cloud.pick(true));}
        @JavascriptInterface public void sync(String delta){cloud.sync(delta);}
        @JavascriptInterface public String mediaSizes(String paths){
            org.json.JSONArray sizes=new org.json.JSONArray();
            try{
                org.json.JSONArray files=new org.json.JSONArray(paths);
                for(int i=0;i<Math.min(128,files.length());i++){
                    String path=files.optString(i);
                    File f=new File(current,path);
                    sizes.put(path.matches(MEDIA)&&f.isFile()?f.length():-1);
                }
            }catch(org.json.JSONException ignored){}
            return sizes.toString();
        }
        @JavascriptInterface public int pages(String path){
            if(!path.matches(MEDIA))return 0;
            File file=new File(current,path);
            try{
                if(path.endsWith(".pdf")){
                    try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY);PdfRenderer pdf=new PdfRenderer(fd)){return pdf.getPageCount();}
                }
                try(ZipFile z=new ZipFile(file)){return images(z).size();}
            }catch(Exception e){return 0;}
        }
        @JavascriptInterface public boolean hasDictionary(){return bundled()||lexicon.file().exists();}
        @JavascriptInterface public String search(String query,String excluded){synchronized(Main.this){return lexicon.lookup(query,excluded);}}
        @JavascriptInterface public String journal(){return readState("journal");}
        @JavascriptInterface public boolean store(String data){
            if(moving.get())return false;
            try{persist("journal",data);return true;}catch(IOException e){return false;}
        }
        @JavascriptInterface public String snapshot(String jpeg,String title){
            if(moving.get()||jpeg.length()>2500000)return "";
            String name;try{name=mediaName(current,title,"jpg");}catch(IOException e){return "";}
            File f=new File(current,name);f.getParentFile().mkdirs();
            try(FileOutputStream out=new FileOutputStream(f)){out.write(android.util.Base64.decode(jpeg,0));return name;}
            catch(Exception e){return "";}
        }
        @JavascriptInterface public void pick(){
            runOnUiThread(()->startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),41));
        }
        @JavascriptInterface public void connect(String code,String delta){
            if(!moving.compareAndSet(false,true))return;
            new Thread(()->{
                try{
                    persist("changes",delta);notice="";
                    Pairing.transfer(code,Main.this);
                    finishTransfer(notice);
                }catch(Exception e){fail(e);}
            }).start();
        }
    }
    String readState(String name){
        try{return new String(new AtomicFile(new File(current,name)).readFully(),StandardCharsets.UTF_8);}
        catch(Exception e){return "{}";}
    }
    void persist(String name,String data)throws IOException{
        current.mkdirs();
        AtomicFile file=new AtomicFile(new File(current,name));
        FileOutputStream f=file.startWrite();
        try{f.write(data.getBytes(StandardCharsets.UTF_8));file.finishWrite(f);}
        catch(IOException e){file.failWrite(f);throw e;}
    }
    @Override protected void onActivityResult(int request,int result,Intent intent){
        super.onActivityResult(request,result,intent);
        if(drive.google.result(request,result,intent))return;
        if(request>=Files.PICK&&request<=Files.RESTORE){files.open(request,result,intent);return;}
        if((request==42||request==43) && result==RESULT_OK && intent!=null){cloud.connect(intent,request==43);return;}
        if(request!=41||result!=RESULT_OK||intent==null||!moving.compareAndSet(false,true))return;
        new Thread(()->{
            try(InputStream stream=getContentResolver().openInputStream(intent.getData())){
                receive(stream,-1);finishTransfer(notice);
            }catch(Exception e){fail(e);}
        }).start();
    }
    static void clear(File root){
        File[] list=root.listFiles();if(list!=null)for(File child:list)clear(child);
        root.delete();
    }
    public void progress(long bytes,long total){runOnUiThread(()->web.evaluateJavascript("window.networkProgress("+bytes+","+total+")",null));}
    public File partial(){return new File(getCacheDir(),"network.partial");}
    public synchronized void receive(InputStream in,long size)throws Exception{
        File stage=new File(getFilesDir(),"incoming");
        clear(stage);new File(stage,"media").mkdirs();
        if(size>stage.getUsableSpace())throw new IOException("Espaço insuficiente no aparelho.");
        // The central directory gives sizes for ZIP64 and for entries with data descriptors.
        File archive=in==null?partial():new File(getCacheDir(),"incoming.nagi");
        try{
            if(in!=null)try(FileOutputStream out=new FileOutputStream(archive)){
                if(size>=0)Pairing.copy(in,out,size);
                else{byte[] buf=new byte[131072];int n;while((n=in.read(buf))>=0)out.write(buf,0,n);}
            }
            try(ZipFile z=new ZipFile(archive)){
                ZipEntry m=z.getEntry("nagi.json");
                if(m==null||m.getSize()>128L*1024*1024)throw new IOException("Manifesto inválido ou grande demais.");
                if(m.getSize()<1)throw new IOException("Pacote vazio.");
                Enumeration<? extends ZipEntry> all=z.entries();
                while(all.hasMoreElements()){
                    ZipEntry entry=all.nextElement();String p=entry.getName();
                    if(!p.equals("dictionary.sqlite")&&!p.equals("pronunciation.sqlite")&&!p.equals("nagi.json")&&!p.matches(MEDIA))continue;
                    if(entry.getSize()<0||entry.getSize()>=stage.getUsableSpace())throw new IOException("Espaço insuficiente para descompactar.");
                    File f=new File(stage,p);
                    if(!f.createNewFile())throw new IOException("Entrada repetida.");
                    try(FileOutputStream output=new FileOutputStream(f); InputStream content=z.getInputStream(entry)){
                        Pairing.copy(content,output,entry.getSize());
                    }
                }
            }
            boolean ok=false,resourcesOnly=false,worksOnly=false;
            try(android.util.JsonReader reader=new android.util.JsonReader(new InputStreamReader(new FileInputStream(new File(stage,"nagi.json")),StandardCharsets.UTF_8))){
                reader.beginObject();while(reader.hasNext()){
                    String key=reader.nextName();
                    if(key.equals("format"))ok="nagi/1".equals(reader.nextString());
                    else if(key.equals("worksOnly"))worksOnly=reader.nextBoolean();
                    else if(key.equals("resourcesOnly"))resourcesOnly=reader.nextBoolean();
                    else if(key.equals("delta")&&reader.nextBoolean())throw new IOException("Abra o pacote exportado no computador.");
                    else if(!key.equals("delta"))reader.skipValue();
                }reader.endObject();
            }
            if(!ok)throw new IOException("Pacote de outra versão.");
            String[] resources={"dictionary.sqlite","pronunciation.sqlite"};
            boolean found=false;
            for(String name:resources){
                File file=new File(stage,name);
                if(!file.isFile())continue;
                try(SQLiteDatabase test=resource(file);
                    Cursor check=test.rawQuery(name.equals(resources[0])?"SELECT term,reading,definition,dict,score FROM terms LIMIT 1":"SELECT e.expression,e.reading,a.data FROM entries e JOIN android a ON a.source=e.source AND a.file=e.file LIMIT 1",null)){
                    if(!check.moveToFirst())throw new IOException("Recurso vazio.");
                    found=true;
                }
            }
            if(worksOnly){
                int n=WorkTransfer.install(this,stage);
                notice=n==0?"As obras já estão no aparelho.":n+" arquivo(s) adicionado(s) à biblioteca.";
                return;
            }
            if(resourcesOnly){
                if(!found)throw new IOException("Nenhum recurso compatível.");
                closeResources();current.mkdirs();
                for(String name:resources){
                    File file=new File(stage,name);
                    if(file.isFile())android.system.Os.rename(file.getPath(),new File(current,name).getPath());
                }
                notice="Recursos instalados. Seus cartões e revisões foram mantidos.";
                return;
            }
            JSONObject state=new JSONObject(readState("journal"));

            if(state.optBoolean("dirty"))throw new IOException("Envie primeiro as alterações ao computador.");
            files.keepLibrary(state,stage);
            closeResources();
            for(String name:new String[]{"dictionary.sqlite","pronunciation.sqlite","personal.sqlite","drive-cache","drive-order"}){
                File old=new File(current,name),next=new File(stage,name);
                if(old.isFile()&&!next.exists())android.system.Os.link(old.getPath(),next.getPath());
            }
            File previous=new File(getFilesDir(),"previous");clear(previous);
            if(current.exists()&&!current.renameTo(previous))throw new IOException("Não foi possível trocar a coleção.");
            if(!stage.renameTo(current)){previous.renameTo(current);throw new IOException("Falha ao instalar coleção.");}
            clear(previous);
            notice="Coleção recebida. Você já pode estudar offline.";
        }finally{archive.delete();clear(stage);}
    }
    public File send()throws Exception{
        String json=readState("changes");
        JSONObject delta=new JSONObject(json);
        if(delta.getJSONArray("lanWorks").length()==0)throw new IOException("Selecione pelo menos uma obra para enviar.");
        File zip=new File(getCacheDir(),"changes.nagi");
        try(ZipOutputStream z=new ZipOutputStream(new FileOutputStream(zip))){
            WorkTransfer.send(current,delta,z,new HashSet<>());
            z.putNextEntry(new ZipEntry("nagi.json"));z.write(json.getBytes(StandardCharsets.UTF_8));z.closeEntry();
        }
        return zip;
    }
    public void confirm(){
        notice="Obras enviadas ao computador.";
    }
    void finishTransfer(String msg){moving.set(false);runOnUiThread(()->web.evaluateJavascript("complete("+JSONObject.quote(msg)+")",null));}
    void fail(Exception e){moving.set(false);runOnUiThread(()->web.evaluateJavascript("failed("+JSONObject.quote(e.getMessage()==null?"Falha na transferência. Confira o código e a rede.":e.getMessage())+")",null));}
    @Override public void onBackPressed(){web.evaluateJavascript("goBack()",value->{if("false".equals(value))moveTaskToBack(true);});}
    @Override protected void onPause(){speech.stop();web.evaluateJavascript("checkpoint()",null);super.onPause();}
    @Override protected void onDestroy(){subtitles.cancel();drive.close();speech.close();closeResources();web.destroy();super.onDestroy();}
}
