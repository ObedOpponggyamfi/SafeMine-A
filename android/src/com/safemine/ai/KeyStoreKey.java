package com.safemine.ai;
import android.content.Context;
import android.security.keystore.*;
import java.io.*;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

/** The records key is random and is itself locked by a key that lives in the phone's Android Keystore and cannot be copied out. */
final class KeyStoreKey {
  private static final String ALIAS = "safemine.master";
  private static File file(Context c) { return new File(c.getFilesDir(), "records.key"); }

  static byte[] get(Context c, boolean hasRecords) throws Exception {
    KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
    File f = file(c);
    if (f.exists()) {
      SecretKey m = (SecretKey) ks.getKey(ALIAS, null);
      if (m == null) throw new IOException("The phone's security key is missing.");
      byte[] b = read(f);
      Cipher x = Cipher.getInstance("AES/GCM/NoPadding");
      x.init(Cipher.DECRYPT_MODE, m, new GCMParameterSpec(128, b, 0, 12));
      return x.doFinal(b, 12, b.length - 12);
    }
    if (hasRecords) throw new IOException("The records key file is missing.");
    KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
    g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
    SecretKey m = g.generateKey();
    byte[] k = Box.newKey();
    Cipher x = Cipher.getInstance("AES/GCM/NoPadding"); x.init(Cipher.ENCRYPT_MODE, m); // the Keystore chooses the nonce
    byte[] iv = x.getIV(), s = x.doFinal(k), o = new byte[12 + s.length];
    if (iv.length != 12) throw new IOException("Unexpected nonce size.");
    System.arraycopy(iv, 0, o, 0, 12); System.arraycopy(s, 0, o, 12, s.length);
    File t = new File(c.getFilesDir(), "records.key.part");
    FileOutputStream w = new FileOutputStream(t);
    try { w.write(o); w.getFD().sync(); } finally { w.close(); }
    if (!t.renameTo(f)) throw new IOException("Could not store the records key.");
    return k;
  }
  static void forget(Context c) throws Exception {
    KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
    if (ks.containsAlias(ALIAS)) ks.deleteEntry(ALIAS);
    file(c).delete();
  }
  static byte[] read(File f) throws IOException {
    InputStream in = new FileInputStream(f);
    try {
      ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[65536]; int k;
      while ((k = in.read(buf)) > 0) b.write(buf, 0, k);
      return b.toByteArray();
    } finally { in.close(); }
  }
}
