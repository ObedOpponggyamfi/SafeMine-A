package com.safemine.ai;
import java.security.SecureRandom;
import javax.crypto.Cipher;
import javax.crypto.spec.*;

/** AES-256-GCM: a fresh 12-byte nonce, then the sealed bytes. Opening anything altered or sealed with another key throws. */
final class Box {
  private static final SecureRandom RND = new SecureRandom();
  private final SecretKeySpec key;
  Box(byte[] k) { if (k.length != 32) throw new IllegalArgumentException("key"); key = new SecretKeySpec(k, "AES"); }
  static byte[] newKey() { byte[] k = new byte[32]; RND.nextBytes(k); return k; }
  byte[] seal(String text) throws Exception {
    byte[] iv = new byte[12]; RND.nextBytes(iv);
    Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(128, iv));
    byte[] s = c.doFinal(text.getBytes("UTF-8")), o = new byte[12 + s.length];
    System.arraycopy(iv, 0, o, 0, 12); System.arraycopy(s, 0, o, 12, s.length);
    return o;
  }
  String open(byte[] b) throws Exception {
    Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, b, 0, 12));
    return new String(c.doFinal(b, 12, b.length - 12), "UTF-8");
  }
}
