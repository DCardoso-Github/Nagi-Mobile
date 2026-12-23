package local.nagi.immersao;

import java.io.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.*;
import android.database.Cursor;
import android.database.sqlite.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

final class DriveAssets {
    static final int CHUNK=4<<20;
    final Main app;
    File current;
    String key;
    DriveAssets(Main app){this.app=app;}
    private static String sha(byte[] data)throws Exception{
        byte[] bytes=MessageDigest.getInstance("SHA-256").digest(data);
        StringBuilder s=new StringBuilder();
        for(byte b:bytes)s.append(String.format(Locale.ROOT,"%02x",b&255));
        return s.toString();
    }
    private File partial(String id)throws Exception{return new File(app.getCacheDir(),"drive-"+sha(id.getBytes(UTF_8))+".part");}
    private File exported(){return new File(app.getCacheDir(),"drive.gz");}
    private byte[] block(File file,int index)throws Exception{
        if(index<0||index>=16384)throw new IOException();
        try(RandomAccessFile in=new RandomAccessFile(file,"r")){
            long offset=(long)index*CHUNK;
            if(in.length()<=offset)throw new EOFException();
            in.seek(offset);byte[] data=new byte[(int)Math.min(CHUNK,in.length()-offset)];
            in.readFully(data);return data;
        }
    }
    byte[] source(JSONObject p)throws Exception{
        if(current==null||!p.getString("key").equals(key))throw new IOException();
        byte[] data=block(current,p.getInt("index"));
        if(p.has("sha")&&!sha(data).equals(p.getString("sha")))throw new IOException("Nagi · O arquivo mudou, reinicie o envio.");
        return data;
    }
    void write(JSONObject p,byte[] data)throws Exception{
        if(!sha(data).equals(p.getString("sha")))throw new IOException("Nagi · Bloco corrompido. Tente baixar novamente.");
        int i=p.getInt("index");if(i<0||i>=16384)throw new IOException();
        try(RandomAccessFile out=new RandomAccessFile(partial(p.getString("key")),"rw")){
            long offset=(long)i*CHUNK;if(offset>out.length())throw new EOFException();
            out.seek(offset);out.write(data);out.setLength(offset+data.length);
        }
    }
    Object run(String op,JSONObject p)throws Exception{
        String id=p.optString("key","");
        if((op.equals("prepare")||op.equals("digest"))&&!id.matches("(voice|word|image|dictionary|bank):.+"))throw new IOException();
        switch(op){
            case "prepare":{
                if(id.startsWith("dictionary:"))current=exportDictionary(id.substring(11));
                else if(id.equals("bank:pronunciation"))current=new File(app.current,"pronunciation.sqlite");
                else{
                    String path=p.getString("local");
                    if(!path.matches(Main.MEDIA))throw new IOException();
                    current=new File(app.current,path);
                }
                if(!current.isFile())throw new IOException();
                key=id;
                return new JSONObject().put("size",current.length()).put("ext",id.startsWith("bank:")?"db":current.getName().substring(current.getName().lastIndexOf('.')+1));
            }
            case "release":current=null;exported().delete();return true;
            case "digest":return new JSONObject().put("sha",sha(source(p)));
            case "cached":
                try{return sha(block(partial(id),p.getInt("index"))).equals(p.getString("sha"));}
                catch(IOException e){return false;}
            case "finish":return finish(p.getJSONObject("item"));
            default:throw new IOException();
        }
    }
    Object finish(JSONObject item)throws Exception{
        String slot=item.getString("slot"),id=item.getString("id"),ext=item.getString("ext");
        if(!slot.matches("voice|word|image|dictionary|bank"))throw new IOException();
        File file=partial(slot+":"+id);
        if(!file.isFile()||file.length()!=item.getLong("size"))throw new IOException();
        if(slot.equals("dictionary")){
            installDictionary(file,id);file.delete();return true;
        }
        if(slot.equals("bank")){
            try(SQLiteDatabase db=Main.resource(file);
                Cursor c=db.rawQuery("SELECT e.expression,e.reading,a.data FROM entries e JOIN android a ON a.source=e.source AND a.file=e.file LIMIT 1",null)){
                if(!c.moveToFirst())throw new IOException();
            }
            synchronized(app){
                app.closeResources();app.current.mkdirs();
                File dest=new File(app.current,"pronunciation.sqlite");
                if(dest.exists()||!file.renameTo(dest))throw new IOException("Nagi · Já há um banco de pronúncia instalado.");
            }
            return true;
        }
        if(!ext.matches("jpg|jpeg|png|webp|webm|mp3|ogg|opus|oga|m4a|flac|aac|wav|gif|avif"))throw new IOException();
        String path=Main.mediaName(app.current,item.getString("title")+"_"+item.getString("kind"),ext);File dest=new File(app.current,path);
        dest.getParentFile().mkdirs();
        if(!file.renameTo(dest))throw new IOException();
        return new JSONObject().put("path",path).put("id",id).put("slot",slot);
    }
    private File exportDictionary(String name)throws Exception{
        for(String path:new String[]{"personal.sqlite","dictionary.sqlite"}){
            File src=new File(app.current,path);if(!src.isFile())continue;
            try(SQLiteDatabase db=Main.resource(src);
                Cursor c=db.rawQuery("SELECT term,reading,definition,score FROM terms WHERE dict=?",new String[]{name})){
                if(!c.moveToFirst())continue;
                try(BufferedWriter out=new BufferedWriter(new OutputStreamWriter(new GZIPOutputStream(new FileOutputStream(exported())),UTF_8))){
                    out.write(new JSONArray().put(new JSONObject().put("title",name).put("entries",c.getCount()).put("enabled",1)).toString()+"\n");
                    int n=0;
                    do{
                        out.write(new JSONArray().put("term").put(name).put(c.getString(0)).put(c.getString(1)).put(c.getString(2))
                            .put("android-"+UUID.randomUUID()).put(c.getLong(3)).put("term").toString()+"\n");n++;
                    }while(c.moveToNext());
                    out.write("[\"end\","+n+"]\n");
                }
                return exported();
            }
        }
        throw new IOException("Nagi · Este pacote não contém verbetes exportáveis.");
    }
    private void installDictionary(File file,String title)throws Exception{
        app.current.mkdirs();
        try(BufferedReader in=new BufferedReader(new InputStreamReader(new GZIPInputStream(new FileInputStream(file)),UTF_8));
            SQLiteDatabase db=SQLiteDatabase.openOrCreateDatabase(app.lexicon.file(),null)){
            if(!title.equals(new JSONArray(in.readLine()).getJSONObject(0).getString("title")))throw new IOException();
            db.beginTransaction();
            try{
                db.execSQL("CREATE TABLE IF NOT EXISTS terms(term TEXT,reading TEXT,definition TEXT,dict TEXT,score INTEGER)");
                db.execSQL("CREATE INDEX IF NOT EXISTS spelling ON terms(term)");
                db.execSQL("CREATE INDEX IF NOT EXISTS kana ON terms(reading)");
                db.execSQL("CREATE INDEX IF NOT EXISTS origin ON terms(dict)");
                db.execSQL("CREATE TABLE IF NOT EXISTS meta(term TEXT,reading TEXT,kind TEXT,dict TEXT,info TEXT)");
                try(Cursor check=db.rawQuery("SELECT 1 FROM terms WHERE dict=? LIMIT 1",new String[]{title})){
                    if(check.moveToFirst())throw new IOException("Nagi · Dicionário já instalado.");
                }
                int count=0,added=0;
                try(SQLiteStatement write=db.compileStatement("INSERT INTO terms VALUES(?,?,?,?,?)");
                    SQLiteStatement meta=db.compileStatement("INSERT INTO meta VALUES(?,?,?,?,?)")){
                    while(true){
                        String line=in.readLine();if(line==null||line.length()>32<<20)throw new IOException();
                        JSONArray v=new JSONArray(line);
                        if(v.getString(0).equals("end")){
                            if(count!=v.getInt(1)||added==0||in.read()!=-1)throw new IOException();
                            break;
                        }
                        count++;
                        if(!title.equals(v.getString(1)))throw new IOException();
                        boolean term=v.getString(0).equals("term");
                        if(!term&&!v.getString(0).equals("meta"))continue;
                        SQLiteStatement stmt=term?write:meta;
                        stmt.bindString(1,v.optString(2,""));stmt.bindString(2,v.optString(3,""));
                        stmt.bindString(3,v.optString(4,""));stmt.bindString(4,title);
                        if(term)stmt.bindLong(5,v.optLong(6));else stmt.bindString(5,v.optString(5,""));
                        stmt.executeInsert();added++;
                    }
                }
                db.setTransactionSuccessful();
            }finally{db.endTransaction();}
        }
    }
}
