package local.nagi.immersao;

import android.content.*;
import android.security.keystore.*;
import android.util.Base64;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;
import java.io.*;
import java.net.*;
import java.security.KeyStore;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Native OAuth and a narrow authenticated transport. Tokens never enter the WebView. */
final class Drive {
    static final String MS="https://login.microsoftonline.com/common/oauth2/v2.0/";
    static final String ALIAS="nagi-drive-v1";
    final Main app;
    final SharedPreferences prefs;
    final DriveAssets assets;
    final ExecutorService worker=Executors.newSingleThreadExecutor();
    private String access="";
    private long expires;
    final GoogleDriveAuth google;
    private final DriveSession session;
    Drive(Main owner){
        app=owner;assets=new DriveAssets(owner);prefs=app.getSharedPreferences("drive",0);
        google=new GoogleDriveAuth(owner);
        session=new DriveSession(google);
        if(!prefs.contains("device"))prefs.edit().putString("device",UUID.randomUUID().toString()).apply();
    }
    void request(int id,String json){
        worker.execute(()->{
            String reply;
            try{
                JSONObject p=new JSONObject(json);
                Object v=run(p.getString("op"),p);
                reply=new JSONObject().put("value",v).toString();
            }catch(Exception e){
                String message=e instanceof IOException?e.getMessage():null;
                if(message==null||!message.startsWith("Nagi "))message="Nagi · Confira a conexão, o espaço livre e o acesso à conta.";
                reply="{\"error\":"+JSONObject.quote(message)+"}";
            }
            final String script="window.driveResult("+id+","+JSONObject.quote(reply)+")";
            app.runOnUiThread(()->{if(!app.isDestroyed())app.web.evaluateJavascript(script,null);});
        });
    }
    void close(){
        google.close();
        worker.shutdownNow();
    }
    String provider(){return prefs.getString("provider","");}
    JSONObject status()throws Exception{
        return new JSONObject().put("device",prefs.getString("device","")).put("provider",provider())
            .put("last",prefs.getLong("last",0)).put("ms",client()!=null);
    }
    String client(){
        try(InputStream in=app.getAssets().open("microsoft.txt")){
            byte[] b=new byte[64];int n=in.read(b);return UUID.fromString(new String(b,0,n,UTF_8).trim()).toString();
        }catch(Exception absent){return null;}
    }
    private String protect(String value,boolean seal)throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(!ks.containsAlias(ALIAS)){
            KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            g.generateKey();
        }
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        if(seal){
            cipher.init(Cipher.ENCRYPT_MODE,ks.getKey(ALIAS,null));
            return Base64.encodeToString(cipher.getIV(),2)+"."+Base64.encodeToString(cipher.doFinal(value.getBytes(UTF_8)),2);
        }
        String[] parts=value.split("\\.");
        cipher.init(Cipher.DECRYPT_MODE,ks.getKey(ALIAS,null),new GCMParameterSpec(128,Base64.decode(parts[0],2)));
        return new String(cipher.doFinal(Base64.decode(parts[1],2)),UTF_8);
    }
    private SharedPreferences catalog(){return app.getSharedPreferences("catalog-accounts",0);}
    boolean hasTmdb(){return catalog().contains("tmdb");}
    JSONArray searchCatalog(String provider,String query,String kind)throws Exception{
        if(provider==null||provider.equals("anilist"))return SeriesTitle.search(query,kind);
        String token=provider.equals("tmdb")&&hasTmdb()?protect(catalog().getString("tmdb",""),false):null;
        return FilmCatalog.search(provider,query,token);
    }
    static byte[] read(InputStream in,int max)throws Exception{
        try(InputStream stream=in;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            Files.copy(stream,out,max);return out.toByteArray();
        }
    }
    static HttpsURLConnection connect(String address)throws Exception{
        URL url=new URL(address);
        if(!"https".equals(url.getProtocol())||url.getUserInfo()!=null)throw new IOException();
        HttpsURLConnection c=(HttpsURLConnection)url.openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(90000);
        return c;
    }
    private JSONObject oauth(String endpoint,String... args)throws Exception{
        StringBuilder form=new StringBuilder("client_id="+client());
        for(int i=0;i<args.length;i+=2)form.append("&").append(args[i]).append("=").append(URLEncoder.encode(args[i+1],"UTF-8"));
        HttpsURLConnection c=connect(MS+endpoint);
        c.setRequestMethod("POST");c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");c.setDoOutput(true);
        try(OutputStream out=c.getOutputStream()){out.write(form.toString().getBytes(UTF_8));}
        try{return new JSONObject(new String(read(c.getResponseCode()>=400?c.getErrorStream():c.getInputStream(),128<<10),UTF_8));}
        finally{c.disconnect();}
    }
    private void authorize(JSONObject token)throws Exception{
        if(!token.has("access_token"))throw new IOException("Nagi · Entre novamente com sua conta Microsoft.");
        String next=token.getString("access_token");
        if(token.has("refresh_token")&&!prefs.edit().putString("refresh",protect(token.getString("refresh_token"),true)).commit())throw new IOException();
        access=next;expires=System.currentTimeMillis()+1000L*(token.optLong("expires_in",3600)-90);
    }
    private String token()throws Exception{
        if(!provider().equals("microsoft"))throw new IOException();
        if(access.isEmpty()||expires<System.currentTimeMillis())
            authorize(oauth("token","grant_type","refresh_token","refresh_token",protect(prefs.getString("refresh",""),false)));
        return access;
    }
    Object run(String op,JSONObject p)throws Exception{
        switch(op){
            case "tmdbSave":{
                String key=p.getString("token").trim().replaceFirst("^Bearer +","").trim();
                FilmCatalog.validate(key);
                if(!catalog().edit().putString("tmdb",protect(key,true)).commit())throw new IOException();
                return true;
            }
            case "tmdbRemove":return catalog().edit().remove("tmdb").commit();
            case "episodeChapters":return EpisodeChapters.inspect(app,p);
            case "skipTimes":return EpisodeChapters.lookup(app,p);
            case "frame":return VideoFrame.read(app,p);
            case "clip":return AudioClip.create(app,p);
            case "status":return status();
            case "begin":
                if(provider().equals("google"))session.begin(prefs.getString("account",""),p.optBoolean("interactive"));
                return status();
            case "login":{
                if(!provider().isEmpty())throw new IOException();
                if(p.getString("provider").equals("google")){
                    String name=google.choose();
                    session.begin(name,true);
                    if(!prefs.edit().putString("provider","google").putString("account",name).commit())throw new IOException();
                }else if(p.getString("provider").equals("microsoft")){
                    if(client()==null)throw new IOException("Nagi · O registro Microsoft ainda não está disponível nesta versão.");
                    JSONObject code=oauth("devicecode","scope","offline_access https://graph.microsoft.com/Files.ReadWrite.AppFolder");
                    final String user=code.getString("user_code");
                    if(!user.matches("[A-Z0-9-]{5,20}"))throw new IOException();
                    app.runOnUiThread(()->app.web.evaluateJavascript("window.driveCode("+JSONObject.quote(user)+")",null));
                    int delay=Math.max(5,code.optInt("interval",5));
                    long end=System.currentTimeMillis()+1000L*Math.min(900,code.optInt("expires_in",900));
                    while(System.currentTimeMillis()<end){
                        Thread.sleep(delay*1000L);
                        JSONObject reply=oauth("token","grant_type","urn:ietf:params:oauth:grant-type:device_code","device_code",code.getString("device_code"));
                        if(reply.optString("error").equals("authorization_pending"))continue;
                        if(reply.optString("error").equals("slow_down")){delay+=5;continue;}
                        authorize(reply);
                        prefs.edit().putString("provider","microsoft").commit();
                        return status();
                    }
                    throw new IOException("Nagi · Código expirado. Entre novamente.");
                }
                else throw new IOException();
                return status();
            }
            case "logout":
                access="";
                session.forget();
                if(!prefs.edit().clear().putString("device",UUID.randomUUID().toString()).commit())throw new IOException();
                app.persist("drive-cache","{}");
                app.persist("drive-order","{}");
                return status();
            case "commit":
                app.persist("drive-order",new JSONObject().put("order",p.getJSONArray("order")).toString());
                app.persist("drive-cache",new JSONObject().put("device",prefs.getString("device","")).put("peers",p.getJSONArray("peers")).toString());
                if(!p.optBoolean("partial"))prefs.edit().putLong("last",p.getLong("last")).apply();
                return true;
            case "http":return http(p);
            default:return assets.run(op,p);
        }
    }
    Object http(JSONObject p)throws Exception{
        if(provider().isEmpty()||!provider().equals(p.getString("provider")))throw new IOException();
        boolean g=provider().equals("google");
        String path=p.getString("path"),verb=p.getString("method");
        if(path.contains("..")||path.contains("\\")||!path.matches(g?"/(upload/)?drive/v3/files.*":"/v1.0/me/drive/.*")||
            !verb.matches("GET|PATCH|POST|PUT"))throw new IOException();
        String url=(g?"https://www.googleapis.com":"https://graph.microsoft.com")+path;
        if(g)return session.send(prefs.getString("account",""),bearer->send(p,url,verb,true,bearer));
        return send(p,url,verb,false,token());
    }
    private Object send(JSONObject p,String url,String verb,boolean g,String bearer)throws Exception{
        HttpsURLConnection c=connect(url);
        try{
            c.setRequestProperty("Authorization","Bearer "+bearer);
            try{c.setRequestMethod(verb);}
            catch(ProtocolException unsupported){
                if(!g||!"PATCH".equals(verb))throw unsupported;
                c.setRequestMethod("POST");
                c.setRequestProperty("X-HTTP-Method-Override","PATCH");
            }
            if(!verb.equals("GET")){
                boolean blob=p.has("source");
                byte[] data=blob?assets.source(p.getJSONObject("source")):p.getJSONObject("json").toString().getBytes(UTF_8);
                c.setDoOutput(true);c.setFixedLengthStreamingMode(data.length);
                c.setRequestProperty("Content-Type",blob?"application/octet-stream":"application/json");
                try(OutputStream out=c.getOutputStream()){out.write(data);}
            }
            int status=c.getResponseCode();
            if(status==401){
                if(g)throw new DriveSession.Unauthorized();
                access="";
            }
            if(g&&status==403)throw new IOException("Nagi · O Drive negou o acesso. Confira a permissão da Nagi e o espaço disponível na conta.");
            if(verb.equals("GET")&&status==302&&!g){
                String target=c.getHeaderField("Location");
                c.disconnect();c=connect(target);status=c.getResponseCode();
            }
            if(status<200||status>=300)throw new IOException("Nagi · A nuvem respondeu "+status+". Verifique o acesso à conta.");
            if(p.has("target")){
                assets.write(p.getJSONObject("target"),read(c.getInputStream(),DriveAssets.CHUNK));return true;
            }
            return new JSONObject(new String(read(c.getInputStream(),32<<20),UTF_8));
        }finally{c.disconnect();}
    }
}
