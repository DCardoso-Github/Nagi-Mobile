package local.nagi.immersao;

import android.database.Cursor;
import android.database.sqlite.*;
import android.util.JsonReader;
import android.util.JsonToken;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.zip.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Import a Yomitan term bank in a single transaction, one row at a time. */
final class Lexicon {
    final Main app;
    Lexicon(Main owner){app=owner;}
    File file(){return new File(app.current,"personal.sqlite");}
    private static String part(JsonReader r,int depth)throws IOException{
        if(depth>40)throw new IOException("Entrada aninhada demais.");
        StringBuilder text=new StringBuilder();
        switch(r.peek()){
            case STRING: case NUMBER:return r.nextString();
            case BEGIN_OBJECT:
                r.beginObject();
                while(r.hasNext()){
                    String k=r.nextName();
                    if("content".equals(k)||"text".equals(k))text.append(part(r,depth+1));
                    else if("tag".equals(k)&&r.peek()==JsonToken.STRING){if(r.nextString().matches("br|div|li|p"))text.append('\n');}
                    else r.skipValue();
                }
                r.endObject();break;
            case BEGIN_ARRAY:
                r.beginArray();
                while(r.hasNext()){
                    if(depth==0&&text.length()>0)text.append('\n');
                    text.append(part(r,depth+1));
                    if(text.length()>200000)throw new IOException("Verbete extenso demais.");
                }
                r.endArray();break;
            default:r.skipValue();
        }
        return text.toString();
    }
    private static int bank(InputStream stream,SQLiteStatement write,String name)throws Exception{
        int count=0;
        try(JsonReader r=new JsonReader(new InputStreamReader(stream,UTF_8))){
            r.beginArray();
            while(r.hasNext()){
                r.beginArray();
                String term=r.nextString(),reading=r.nextString();
                r.skipValue();r.skipValue();
                int score=r.peek()==JsonToken.NUMBER?(int)r.nextDouble():0;
                if(r.peek()==JsonToken.NULL)r.nextNull();
                String meaning=part(r,0).trim().replaceAll("\\n{3,}","\n\n");
                while(r.hasNext())r.skipValue();
                r.endArray();
                if(meaning.isEmpty()||term.isEmpty())continue;
                write.bindString(1,term);write.bindString(2,reading.isEmpty()?term:reading);
                write.bindString(3,meaning);write.bindString(4,name);write.bindLong(5,score);
                write.executeInsert();count++;
            }
            r.endArray();
        }
        return count;
    }
    String install(InputStream in)throws Exception{
        File temp=new File(app.getCacheDir(),"lexicon.zip");
        try{
            try(OutputStream out=new FileOutputStream(temp)){Files.copy(in,out,1024L<<20);}
            try(ZipFile z=new ZipFile(temp)){
                ZipEntry index=z.getEntry("index.json");
                if(index==null)throw new IOException("Selecione o ZIP de um dicionário Yomitan.");
                ByteArrayOutputStream buf=new ByteArrayOutputStream();
                try(InputStream meta=z.getInputStream(index)){Files.copy(meta,buf,1<<20);}
                String name=new JSONObject(buf.toString("UTF-8")).getString("title").trim();
                if(name.isEmpty()||name.length()>200)throw new IOException();
                app.current.mkdirs();
                try(SQLiteDatabase db=SQLiteDatabase.openOrCreateDatabase(file(),null)){
                    db.beginTransaction();
                    try{
                        db.execSQL("CREATE TABLE IF NOT EXISTS terms(term TEXT,reading TEXT,definition TEXT,dict TEXT,score INTEGER)");
                        db.execSQL("CREATE INDEX IF NOT EXISTS spelling ON terms(term)");
                        db.execSQL("CREATE INDEX IF NOT EXISTS kana ON terms(reading)");
                        db.execSQL("CREATE INDEX IF NOT EXISTS origin ON terms(dict)");
                        ensureInventory(db);
                        db.delete("terms","dict=?",new String[]{name});
                        int count=0;
                        long limit=2048L<<20;
                        try(SQLiteStatement write=db.compileStatement("INSERT INTO terms VALUES(?,?,?,?,?)")){
                            Enumeration<? extends ZipEntry> all=z.entries();
                            while(all.hasMoreElements()){
                                ZipEntry e=all.nextElement();
                                if(!e.getName().matches("term_bank_\\d+\\.json"))continue;
                                if(e.getSize()<0||e.getSize()>limit||e.getSize()>256L<<20)throw new IOException("Banco de termos extenso demais.");
                                limit-=e.getSize();
                                try(InputStream stream=z.getInputStream(e)){count+=bank(stream,write,name);}
                            }
                        }
                        if(count==0)throw new IOException("O pacote não contém um banco de termos.");
                        remember(db,name,count);
                        db.setTransactionSuccessful();
                        return name+" · "+count+" entradas";
                    }finally{db.endTransaction();}
                }
            }
        }finally{temp.delete();}
    }
String levels(){
        File bundled=new File(app.current,"dictionary.sqlite");
        JSONArray rows=new JSONArray();
        for(File src:new File[]{file(),bundled})if(src.isFile())try(SQLiteDatabase db=Main.resource(src);
            Cursor c=db.rawQuery("SELECT term,reading,info,dict FROM meta WHERE kind='freq' AND info GLOB '*N[1-5]*' LIMIT 30000",null)){
            java.util.regex.Pattern pattern=java.util.regex.Pattern.compile("N[1-5]\\b");
            while(c.moveToNext()){
                JSONObject info=new JSONObject(c.getString(2).trim().startsWith("{")?c.getString(2):"{}");
                Object freq=info.opt("frequency");
                String value=freq instanceof JSONObject?((JSONObject)freq).optString("displayValue"):String.valueOf(freq);
                java.util.regex.Matcher m=pattern.matcher(value);
                if(m.find())rows.put(new JSONArray().put(c.getString(0)).put(c.getString(1)).put(m.group()).put(c.getString(3)));
            }
        }catch(Exception ignored){}
        return rows.toString();
    }
    // Cloud preferences take precedence over a transferred bundle and the desktop defaults.
    private List<String> order(){
        ArrayList<String> names=new ArrayList<>();
        try{
            JSONArray live=new JSONObject(app.readState("drive-order")).optJSONArray("order");
            if(live!=null)for(int i=0;i<live.length();i++)names.add(live.getString(i));
        }catch(Exception ignored){}
        if(names.isEmpty()&&new File(app.current,"dictionary.sqlite").isFile())
            try(SQLiteDatabase db=Main.resource(new File(app.current,"dictionary.sqlite"));
                Cursor c=db.rawQuery("SELECT title FROM preferences ORDER BY priority,title",null)){
                while(c.moveToNext())names.add(c.getString(0));
            }catch(Exception legacy){}
        if(names.isEmpty())try(InputStream in=app.getAssets().open("dictionaries.json")){
            ByteArrayOutputStream buf=new ByteArrayOutputStream();Files.copy(in,buf,1<<20);
            JSONArray pref=new JSONArray(buf.toString("UTF-8"));
            for(int i=0;i<pref.length();i++)names.add(pref.getJSONObject(i).getString("title"));
        }catch(Exception ignored){}
        return names;
    }
    private static int rank(List<String> order,String title){
        int index=order.indexOf(title);return index<0?Integer.MAX_VALUE:index;
    }
    private static JSONArray sorted(JSONArray rows,List<String> order,String q){
        List<JSONObject> items=new ArrayList<>();
        for(int i=0;i<rows.length();i++)items.add(rows.optJSONObject(i));
        String key=q.isEmpty()?"title":"source";
        items.sort(Comparator.comparingInt((JSONObject a)->q.equals(a.optString("term"))?0:1)
            .thenComparingInt(a->rank(order,a.optString(key))).thenComparing(a->a.optString(key))
            .thenComparingInt(a->-a.optInt("score")));
        return new JSONArray(q.isEmpty()?items:items.subList(0,Math.min(60,items.size())));
    }
    static boolean hasTable(SQLiteDatabase db,String table){
        try(Cursor c=db.rawQuery("SELECT 1 FROM sqlite_master WHERE name=? AND type='table'",new String[]{table})){
            return c.moveToFirst();
        }
    }
    // Index the package names once, including dictionaries without a term bank.
    static void ensureInventory(SQLiteDatabase db){
        if(hasTable(db,"cloud_packages"))return;
        db.execSQL("CREATE TABLE cloud_packages(title TEXT PRIMARY KEY,entries INTEGER,imported INTEGER)");
        db.execSQL("INSERT INTO cloud_packages SELECT dict,count(*),0 FROM terms GROUP BY dict");
        if(hasTable(db,"meta"))db.execSQL("INSERT OR IGNORE INTO cloud_packages SELECT dict,count(*),0 FROM meta GROUP BY dict");
    }
    JSONArray removed(){
        JSONArray items=new JSONArray();
        if(file().isFile())try(SQLiteDatabase db=Main.resource(file())){
            if(hasTable(db,"removed_packages"))try(Cursor c=db.rawQuery("SELECT title FROM removed_packages ORDER BY title",null)){
                while(c.moveToNext())items.put(c.getString(0));
            }
        }
        return items;
    }
    // A title can exist in both the imported bundle and the personal database.
    // Update both inventories and the local download exclusion atomically.
    boolean uninstall(String title,String stamp,boolean restore)throws Exception{
        if(title.isEmpty()||title.length()>300)throw new IOException();
        synchronized(app){
            File bundle=new File(app.current,"dictionary.sqlite");
            app.closeResources();
            if(!restore){
                JSONArray items=new JSONArray(list());
                boolean found=false;
                for(int i=0;i<items.length();i++){
                    JSONObject item=items.getJSONObject(i);
                    if(title.equals(item.getString("title")) && stamp.equals(item.getString("stamp")))found=true;
                }
                if(!found)throw new IOException("Nagi · O dicionário mudou. Abra a lista novamente.");
            }
            app.current.mkdirs();
            try(SQLiteDatabase db=SQLiteDatabase.openOrCreateDatabase(file(),null)){
                try{db.execSQL("PRAGMA trusted_schema=OFF");}catch(Exception ignored){}
                if(!restore && bundle.isFile())db.execSQL("ATTACH DATABASE ? AS pack",new Object[]{bundle.getAbsolutePath()});
                db.beginTransaction();
                try{
                    db.execSQL("CREATE TABLE IF NOT EXISTS removed_packages(title TEXT PRIMARY KEY)");
                    if(restore)db.delete("removed_packages","title=?",new String[]{title});
                    else{
                        db.execSQL("CREATE TABLE IF NOT EXISTS terms(term TEXT,reading TEXT,definition TEXT,dict TEXT,score INTEGER)");
                        ensureInventory(db);
                        for(String prefix:new String[]{"main","pack"}){
                            if(prefix.equals("pack")&&!bundle.isFile())continue;
                            Set<String> tables=new HashSet<>();
                            try(Cursor c=db.rawQuery("SELECT name FROM "+prefix+".sqlite_master WHERE type='table'",null)){
                                while(c.moveToNext())tables.add(c.getString(0));
                            }
                            for(String table:new String[]{"terms","meta","cloud_packages","packages","preferences"}){
                                if(!tables.contains(table))continue;
                                String key=table.equals("terms")||table.equals("meta")?"dict":"title";
                                db.execSQL("DELETE FROM "+prefix+"."+table+" WHERE "+key+"=?",new Object[]{title});
                            }
                        }
                        db.execSQL("INSERT OR IGNORE INTO removed_packages VALUES(?)",new Object[]{title});
                    }
                    db.setTransactionSuccessful();
                }finally{db.endTransaction();}
            }
            return true;
        }
    }
    static void remember(SQLiteDatabase db,String title,int count){
        if(hasTable(db,"removed_packages"))db.delete("removed_packages","title=?",new String[]{title});
        db.execSQL("INSERT OR REPLACE INTO cloud_packages VALUES(?,?,?)",new Object[]{title,count,System.currentTimeMillis()});
    }
    String list(){
        JSONArray rows=new JSONArray();
        Set<String> seen=new HashSet<>();
        for(File src:new File[]{file(),new File(app.current,"dictionary.sqlite")}){
            if(!src.isFile())continue;
            try(SQLiteDatabase db=Main.resource(src)){
                boolean personal=src.equals(file());
                String sql=personal?"SELECT title,entries,imported FROM cloud_packages":"SELECT title,entries,0 FROM packages";
                if(personal&&!hasTable(db,"cloud_packages")){
                    sql="SELECT dict,count(*),0 FROM terms GROUP BY dict";
                    if(hasTable(db,"meta"))sql+=" UNION ALL SELECT dict,count(*),0 FROM meta GROUP BY dict";
                }
                try(Cursor c=db.rawQuery(sql,null)){
                    while(c.moveToNext())if(seen.add(c.getString(0)))rows.put(new JSONObject().put("title",c.getString(0))
                        .put("count",c.getInt(1)).put("stamp",c.getLong(2)+":"+c.getInt(1)));
                }
            }catch(Exception ignored){}
        }
        return sorted(rows,order(),"").toString();
    }
    private Inflection inflection;

    // Use both SQLite indexes in batches. A joined reading and spelling
    // match still contributes only one sense per source row.
    private static void find(SQLiteDatabase db, Map<String,JSONArray> groups,
                             Map<String,String> keys, Set<String> hidden)throws Exception{
        if(db==null)return;
        List<String> words=new ArrayList<>(keys.keySet());
        Set<Long> seen=new HashSet<>();
        for(int i=0;i<words.size();i+=300){
            String[] args=words.subList(i,Math.min(i+300,words.size())).toArray(new String[0]);
            StringJoiner slots=new StringJoiner(",");
            for(int j=1;j<=args.length;j++)slots.add("?"+j);
            String sql="SELECT term,reading,definition,dict,score,rowid FROM terms WHERE term IN ("+slots+") OR reading IN ("+slots+")";
            try(Cursor c=db.rawQuery(sql,args)){
                while(c.moveToNext()){
                    if(hidden.contains(c.getString(3))||!seen.add(c.getLong(5)))continue;
                    String term=c.getString(0),reading=c.getString(1);
                    String target=keys.get(term),kana=keys.get(reading);
                    if(target==null||(kana!=null&&kana.length()>target.length()))target=kana;
                    if(target==null)continue;
                    groups.computeIfAbsent(target,k->new JSONArray()).put(new JSONObject()
                        .put("term",term).put("reading",reading).put("definition",c.getString(2))
                        .put("source",c.getString(3)).put("target",target).put("score",c.getInt(4)));
                }
            }
        }
    }
    String lookup(String query,String exclusions){
        if(query.isEmpty())return "[]";
        try(SQLiteDatabase personal=file().isFile()?Main.resource(file()):null){
            if(app.dict==null&&new File(app.current,"dictionary.sqlite").isFile())app.dict=Main.resource(new File(app.current,"dictionary.sqlite"));
            JSONArray disabled=new JSONArray(exclusions);
            Set<String> hidden=new HashSet<>();
            for(int i=0;i<disabled.length();i++)hidden.add(disabled.getString(i));
            if(inflection==null)inflection=new Inflection(app.getAssets().open("japanese.rules"));
            Map<String,String> keys=inflection.scan(query);
            Map<String,JSONArray> groups=new LinkedHashMap<>();
            find(personal,groups,keys,hidden);
            find(app.dict,groups,keys,hidden);
            List<String> priority=order();
            JSONArray results=new JSONArray();
            for(String surface:new LinkedHashSet<>(keys.values())){
                JSONArray rows=groups.get(surface);
                if(rows==null)continue;
                boolean shortKana=results.length()>0&&surface.length()==1&&surface.charAt(0)>='ぁ'&&surface.charAt(0)<='ヿ';
                JSONArray ranked=sorted(rows,priority,surface);
                for(int i=0;i<ranked.length();i++){
                    JSONObject item=ranked.getJSONObject(i);
                    if(!shortKana||surface.equals(item.optString("term")))results.put(item);
                }
            }
            return results.toString();
        }catch(Exception ignored){}
        return "[]";
    }
}
