package com.safemine.ai;
import android.content.*;
import android.database.Cursor;
import android.database.sqlite.*;
import android.net.Uri;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import org.json.*;
import java.io.*;
import java.util.Arrays;

/** Everything the interface may ask of Android. Records are sealed one by one before they reach the database. */
public class Bridge {
  private final MainActivity act;
  private SQLiteDatabase db;
  private Box box;
  private boolean failed;
  Bridge(MainActivity a) { act = a; }

  private static String err(Throwable e) {
    try { return new JSONObject().put("error", e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()).toString(); }
    catch (JSONException x) { return "{\"error\":\"unknown\"}"; }
  }
  @JavascriptInterface public synchronized String open() {
    try {
      if (db == null) {
        db = act.openOrCreateDatabase("records.db", Context.MODE_PRIVATE, null);
        db.execSQL("CREATE TABLE IF NOT EXISTS rec(id INTEGER PRIMARY KEY AUTOINCREMENT, t TEXT NOT NULL, d BLOB NOT NULL)");
        db.execSQL("CREATE INDEX IF NOT EXISTS rec_t ON rec(t, id)");
      }
      if (box == null) {
        Box b = new Box(KeyStoreKey.get(act, count() > 0));
        Cursor c = db.rawQuery("SELECT d FROM rec ORDER BY id LIMIT 1", null); // prove the key fits before using it
        try { if (c.moveToFirst()) b.open(c.getBlob(0)); } finally { c.close(); }
        box = b;
      }
      failed = false; return "{}";
    } catch (Throwable e) { failed = true; return err(e); }
  }
  private long count() { SQLiteStatement s = db.compileStatement("SELECT COUNT(*) FROM rec"); try { return s.simpleQueryForLong(); } finally { s.close(); } }

  /** Only after open() has failed: clears records that can no longer be read, so a backup can be restored. */
  @JavascriptInterface public synchronized String reset() {
    try {
      if (!failed) throw new IOException("The records are readable, so they were not cleared.");
      if (db != null) { db.close(); db = null; }
      act.deleteDatabase("records.db"); KeyStoreKey.forget(act); box = null;
      return "{}";
    } catch (Throwable e) { return err(e); }
  }

  @JavascriptInterface public synchronized String load(String type, int after, int limit, boolean newestFirst) {
    Cursor c = null;
    try {
      c = db.rawQuery("SELECT id, d FROM rec WHERE t = ? AND id > " + after + " ORDER BY id " + (newestFirst ? "DESC" : "ASC") + " LIMIT " + limit, new String[]{type});
      StringBuilder s = new StringBuilder("{\"rows\":["); boolean first = true;
      while (c.moveToNext()) {
        if (!first) s.append(','); first = false;
        s.append('[').append(c.getLong(0)).append(',').append(box.open(c.getBlob(1))).append(']');
      }
      return s.append("]}").toString();
    } catch (Throwable e) { failed = true; return err(e); }
    finally { if (c != null) c.close(); }
  }

  /** rows: [[type, id or null, "json"], ...], all inside the caller's transaction. */
  private JSONArray write(JSONArray rows) throws Exception {
    JSONArray ids = new JSONArray();
    SQLiteStatement add = db.compileStatement("INSERT INTO rec(t, d) VALUES(?, ?)"), put = db.compileStatement("INSERT OR REPLACE INTO rec(id, t, d) VALUES(?, ?, ?)");
    try {
      for (int i = 0; i < rows.length(); i++) {
        JSONArray r = rows.getJSONArray(i); byte[] d = box.seal(r.getString(2));
        if (r.isNull(1)) { add.bindString(1, r.getString(0)); add.bindBlob(2, d); ids.put(add.executeInsert()); }
        else { put.bindLong(1, r.getLong(1)); put.bindString(2, r.getString(0)); put.bindBlob(3, d); ids.put(put.executeInsert()); }
      }
    } finally { add.close(); put.close(); }
    return ids;
  }
  @JavascriptInterface public synchronized String put(String rows) {
    try {
      JSONArray a = new JSONArray(rows), ids;
      db.beginTransaction(); try { ids = write(a); db.setTransactionSuccessful(); } finally { db.endTransaction(); }
      return new JSONObject().put("ids", ids).toString();
    } catch (Throwable e) { return err(e); }
  }
  /** Used when restoring. The on-phone daily copies hold no photos, so those are kept in that case. */
  @JavascriptInterface public synchronized String replaceRecords(String rows, boolean keepPhotos) {
    try {
      JSONArray a = new JSONArray(rows);
      db.beginTransaction(); try { db.delete("rec", keepPhotos ? "t <> 'photo'" : null, null); write(a); db.setTransactionSuccessful(); } finally { db.endTransaction(); }
      return "{}";
    } catch (Throwable e) { return err(e); }
  }
  @JavascriptInterface public synchronized String remove(String rows) {
    try {
      JSONArray a = new JSONArray(rows);
      db.beginTransaction();
      try {
        for (int i = 0; i < a.length(); i++) db.delete("rec", "t = ? AND id = ?", new String[]{a.getJSONArray(i).getString(0), String.valueOf(a.getJSONArray(i).getLong(1))});
        db.setTransactionSuccessful();
      } finally { db.endTransaction(); }
      return "{}";
    } catch (Throwable e) { return err(e); }
  }

  // ---- daily copies on this phone, sealed with the same key ----
  private File copyDir() { File d = new File(act.getFilesDir(), "copies"); d.mkdirs(); return d; }
  @JavascriptInterface public synchronized String copyWrite(String name, String text) {
    try {
      File tmp = new File(copyDir(), "tmp.part");
      FileOutputStream o = new FileOutputStream(tmp);
      try { o.write(box.seal(text)); o.getFD().sync(); } finally { o.close(); }
      if (!tmp.renameTo(new File(copyDir(), new File(name).getName()))) throw new IOException("Could not store the copy");
      String[] n = names(); for (int i = 0; i < n.length - 7; i++) new File(copyDir(), n[i]).delete();
      return "{}";
    } catch (Throwable e) { return err(e); }
  }
  private String[] names() {
    String[] n = copyDir().list(new FilenameFilter() { @Override public boolean accept(File d, String x) { return x.endsWith(".dc"); } });
    if (n == null) return new String[0]; Arrays.sort(n); return n;
  }
  @JavascriptInterface public String copies() { JSONArray a = new JSONArray(); String[] n = names(); for (int i = n.length - 1; i >= 0; i--) a.put(n[i]); return a.toString(); }
  @JavascriptInterface public synchronized String copyRead(String name) {
    try { return new JSONObject().put("text", box.open(KeyStoreKey.read(new File(copyDir(), new File(name).getName())))).toString(); }
    catch (Throwable e) { return err(e); }
  }

  // ---- files, calls, messages ----
  @JavascriptInterface public void secure(final boolean on) { act.runOnUiThread(new Runnable() { @Override public void run() { act.secure(on); } }); }
  @JavascriptInterface public void saveFile(final String name, final String b64) {
    final byte[] data = Base64.decode(b64, Base64.DEFAULT);
    act.runOnUiThread(new Runnable() { @Override public void run() { act.saveAs(name, data); } });
  }
  @JavascriptInterface public String shareFile(String name, String b64) {
    try {
      File[] old = ShareProvider.dir(act).listFiles();
      if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 3600000L) f.delete();
      final String safe = name.replaceAll("[^A-Za-z0-9._ -]", "_");
      FileOutputStream o = new FileOutputStream(new File(ShareProvider.dir(act), safe));
      try { o.write(Base64.decode(b64, Base64.DEFAULT)); } finally { o.close(); }
      final Uri u = new Uri.Builder().scheme("content").authority(ShareProvider.AUTH).appendPath(safe).build();
      act.runOnUiThread(new Runnable() { @Override public void run() {
        Intent i = new Intent(Intent.ACTION_SEND).setType(ShareProvider.mime(safe)).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri(safe, u));
        act.startActivity(Intent.createChooser(i, "Share " + safe));
      }});
      return "{}";
    } catch (Throwable e) { return err(e); }
  }
  @JavascriptInterface public String shareText(final String text) {
    act.runOnUiThread(new Runnable() { @Override public void run() { act.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), "Share")); } });
    return "{}";
  }
}
