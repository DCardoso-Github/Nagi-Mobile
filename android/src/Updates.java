package local.nagi.immersao;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.widget.Toast;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.*;

// All URLs, destinations and installation parameters stay on the native side.
final class Updates {
    static final String REPO="DCardoso-Github/Nagi-Mobile";
    static final int MAX=150*1024*1024;
    final Main app;
    final SharedPreferences prefs;
    final AtomicBoolean busy=new AtomicBoolean();
    volatile String message="Verifique se há uma versão nova.";
    volatile boolean ready;
    Updates(Main owner){
        app=owner;
        prefs=owner.getSharedPreferences("updates",Context.MODE_PRIVATE);
    }
    boolean enabled(){return prefs.getBoolean("automatic",true);}
    void schedule(){
        if(enabled() && System.currentTimeMillis()-prefs.getLong("checked",0)>21600000L) run(false,true);
    }
    void notifyPage(String value){
        message=value;
        app.runOnUiThread(()->{
            if(!app.isDestroyed())app.web.evaluateJavascript("window.updateStatus && window.updateStatus()",null);
        });
    }
    static HttpURLConnection connect(String link)throws IOException{
        for(int i=0;i<6;i++){
            URL u=new URL(link);
            if(!"https".equals(u.getProtocol())||(!u.getHost().equals("api.github.com")&&!u.getHost().equals("github.com")&&!u.getHost().endsWith(".githubusercontent.com")))throw new IOException();
            HttpURLConnection conn=(HttpURLConnection)u.openConnection();
            conn.setConnectTimeout(12000);conn.setReadTimeout(30000);
            conn.setInstanceFollowRedirects(false);conn.setRequestProperty("User-Agent","Nagi-Mobile");
            int code=conn.getResponseCode();
            if(code==200)return conn;
            String next=conn.getHeaderField("Location");conn.disconnect();
            if(code<300||code>399||next==null)throw new IOException();
            link=next;
        }
        throw new IOException();
    }
    static void fetch(String link,long limit,OutputStream out)throws Exception{
        HttpURLConnection conn=connect(link);
        try(InputStream in=conn.getInputStream()){
            byte[] buf=new byte[32768];int n;
            while((n=in.read(buf))!=-1){
                limit-=n;if(limit<0)throw new IOException();
                out.write(buf,0,n);
            }
        }finally{conn.disconnect();}
    }
    static int compare(String left,String right)throws IOException{
        String pattern="(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})";
        if(!left.matches(pattern)||!right.matches(pattern))throw new IOException();
        String[] a=left.split("\\."),b=right.split("\\.");
        for(int i=0;i<3;i++){
            int diff=Integer.parseInt(a[i])-Integer.parseInt(b[i]);
            if(diff!=0)return diff;
        }
        return 0;
    }
    boolean verified(File file,long size,String hash,PackageInfo local,String version)throws Exception{
        if(file.length()!=size)return false;
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(file)){
            byte[] buf=new byte[65536];int n;
            while((n=in.read(buf))!=-1)digest.update(buf,0,n);
        }
        StringBuilder hex=new StringBuilder();
        for(byte b:digest.digest())hex.append(String.format(java.util.Locale.US,"%02x",b&255));
        if(!hash.equals("sha256:"+hex))return false;
        PackageInfo next=app.getPackageManager().getPackageArchiveInfo(file.getAbsolutePath(),PackageManager.GET_SIGNATURES);
        return next!=null && local.packageName.equals(next.packageName) && next.versionCode>local.versionCode &&
            version.equals(next.versionName) && local.signatures!=null && local.signatures.length>0 && Arrays.equals(local.signatures,next.signatures);
    }
    void run(boolean install,boolean scheduled){
        if(!busy.compareAndSet(false,true))return;
        ready=false; notifyPage("Consultando atualizações…");
        new Thread(()->{
            File tmp=new File(app.getCacheDir(),"update.part");
            try{
                PackageInfo local=app.getPackageManager().getPackageInfo(app.getPackageName(),PackageManager.GET_SIGNATURES);
                ByteArrayOutputStream response=new ByteArrayOutputStream();
                fetch("https://api.github.com/repos/"+REPO+"/releases/latest",1048576,response);
                JSONObject doc=new JSONObject(response.toString("UTF-8"));
                String tag=doc.getString("tag_name");
                if(!tag.startsWith("v")||doc.getBoolean("draft")||doc.getBoolean("prerelease"))throw new IOException();
                String version=tag.substring(1);
                if(compare(version,local.versionName)<=0){
                    prefs.edit().putLong("checked",System.currentTimeMillis()).apply();
                    message="Você está na versão mais recente.";return;
                }
                String name="Nagi-Mobile-"+version+".apk";
                String link="https://github.com/"+REPO+"/releases/download/"+tag+"/"+name;
                JSONArray assets=doc.getJSONArray("assets");
                for(int i=0;i<assets.length();i++){
                    JSONObject a=assets.getJSONObject(i);
                    if(!name.equals(a.optString("name"))||!link.equals(a.optString("browser_download_url"))||!"uploaded".equals(a.optString("state")))continue;
                    long size=a.getLong("size");String hash=a.getString("digest");
                    if(size<=0||size>MAX||!hash.matches("sha256:[a-f0-9]{64}"))throw new IOException();
                    File file=new File(app.getCacheDir(),"nagi-update.apk");
                    if(!verified(file,size,hash,local,version)){
                        if(scheduled&&!enabled()){message="Download automático desativado.";return;}
                        notifyPage("Baixando a versão "+version+"…");
                        try(FileOutputStream out=new FileOutputStream(tmp)){fetch(link,size,out);out.getFD().sync();}
                        if(!tmp.renameTo(file)||!verified(file,size,hash,local,version)){
                            file.delete();message="O pacote não passou na verificação. Nenhuma atualização foi instalada.";return;
                        }
                    }
                    ready=true;message="Versão "+version+" pronta para instalar.";
                    if(install){
                        if(app.moving.get()){message="Aguarde a transferência terminar.";return;}
                        if(!app.getPackageManager().canRequestPackageInstalls()){
                            message="Autorize a Nagi e toque em instalar novamente.";
                            app.runOnUiThread(()->{
                                try{app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+app.getPackageName())));}
                                catch(Exception e){notifyPage("Autorize a instalação da Nagi nos ajustes do Android.");}
                            });return;
                        }
                        install(file);
                    }
                    return;
                }
                message="O APK está em preparação. Tente novamente mais tarde.";
            }catch(Exception e){message="Não foi possível atualizar. Confira a conexão e tente novamente.";}
            finally{tmp.delete();busy.set(false);notifyPage(message);}
        }).start();
    }
    void install(File file)throws Exception{
        PackageInstaller manager=app.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(app.getPackageName());
        if(Build.VERSION.SDK_INT>=31)p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        int id=manager.createSession(p);
        try(PackageInstaller.Session s=manager.openSession(id)){
            try(InputStream in=new FileInputStream(file);OutputStream out=s.openWrite("base.apk",0,file.length())){
                byte[] bytes=new byte[65536];int n;
                while((n=in.read(bytes))!=-1)out.write(bytes,0,n);
                s.fsync(out);
            }
            Intent result=new Intent(app,UpdateResult.class).setAction(app.getPackageName()+".INSTALL_RESULT");
            int flags=PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0);
            s.commit(PendingIntent.getActivity(app,id,result,flags).getIntentSender());
        }catch(Exception e){manager.abandonSession(id);throw e;}
    }
}
