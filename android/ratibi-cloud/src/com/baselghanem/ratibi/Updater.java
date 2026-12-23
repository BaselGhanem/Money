package com.baselghanem.ratibi.cloud;
import android.app.Activity;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Arrays;
final class Updater {
 static final String REPO="BaselGhanem/Money", APK="Ratibi.apk", MANIFEST="money-android-update.json";
 static final int SETTINGS=53;
 private final Activity a;
 Updater(Activity a){this.a=a;}
 long installed() throws Exception {return version(a.getPackageManager().getPackageInfo(a.getPackageName(),0));}
 static long version(PackageInfo p){return Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;}
 static int flag(){return Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;}
 static Signature[] signers(PackageInfo p){return Build.VERSION.SDK_INT>=28?p.signingInfo.getApkContentsSigners():p.signatures;}
 static final class NoRelease extends IOException {private static final long serialVersionUID=1L;}
 static final class Release {long code;String version,notes,sha,url;}
 Release check()throws Exception{
   JSONObject m=new JSONObject(read("https://baselghanem.github.io/Money/downloads/ratibi-cloud/latest.json",65536,false));
   if(!a.getPackageName().equals(m.getString("package")))throw new IOException("Wrong package");
   Release r=new Release();r.code=m.getLong("versionCode");r.version=m.getString("versionName");r.notes=m.optString("notes");r.sha=m.getString("sha256");
   if(!r.version.matches("[0-9]+[.][0-9]+[.][0-9]+")||!r.sha.matches("[0-9a-fA-F]{64}"))throw new IOException("Invalid manifest");
   r.url="https://baselghanem.github.io/Money/downloads/ratibi-cloud/"+r.version+"/Ratibi.apk";return r;
 }
 static boolean allowed(URL u){return "https".equals(u.getProtocol())&&u.getUserInfo()==null&&"baselghanem.github.io".equals(u.getHost())&&(u.getPort()==-1||u.getPort()==443)&&u.getPath().startsWith("/Money/downloads/ratibi-cloud/");}

 static InputStream open(String url,boolean json)throws Exception{
   URL u=new URL(url);for(int i=0;i<5;i++){
    if(!allowed(u))throw new IOException("Untrusted update host");
    HttpURLConnection c=(HttpURLConnection)u.openConnection();c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setRequestProperty("Cache-Control","no-cache");c.setConnectTimeout(8000);c.setReadTimeout(12000);
    if(json)c.setRequestProperty("Accept","application/vnd.github+json");
    int s=c.getResponseCode();if(s>=300&&s<400){String next=c.getHeaderField("Location");c.disconnect();if(next==null)throw new IOException("Invalid redirect");u=new URL(u,next);continue;}
    if(s!=200){c.disconnect();if(json&&s==404)throw new NoRelease();throw new IOException("HTTP "+s);}
    return new FilterInputStream(c.getInputStream()){public void close()throws IOException{try{super.close();}finally{c.disconnect();}}};
   }throw new IOException("Too many redirects");
 }
 static String read(String url,int max,boolean json)throws Exception {try(InputStream in=open(url,json);ByteArrayOutputStream bytes=new ByteArrayOutputStream()){copy(in,bytes,max,null);return bytes.toString("UTF-8");}}
 static void copy(InputStream in,OutputStream out,long max,MessageDigest md)throws Exception{byte[] b=new byte[16384];long n=0;for(int i;(i=in.read(b))!=-1;){n+=i;if(n>max)throw new IOException("Download too large");if(md!=null)md.update(b,0,i);out.write(b,0,i);}}
 void download(Release r)throws Exception {
  if(r.code<=installed())throw new IOException("Not a newer build");
  File tmp=new File(a.getCacheDir(),"candidate.apk");try{
   MessageDigest d=MessageDigest.getInstance("SHA-256"); try(InputStream in=open(r.url,false);FileOutputStream out=new FileOutputStream(tmp)){copy(in,out,40*1024*1024,d);}
   StringBuilder hash=new StringBuilder();for(byte v:d.digest())hash.append(String.format(java.util.Locale.ROOT,"%02x",v&255));
   PackageManager pm=a.getPackageManager();PackageInfo built=pm.getPackageArchiveInfo(tmp.toString(),flag());
   if(!hash.toString().equalsIgnoreCase(r.sha)||built==null||!a.getPackageName().equals(built.packageName)||r.code!=version(built)||!Arrays.equals(signers(built),signers(pm.getPackageInfo(a.getPackageName(),flag()))))throw new IOException("Update verification failed");
   if(!tmp.renameTo(new File(a.getCacheDir(),APK)))throw new IOException("Could not stage update");
  }finally{tmp.delete();}
 }
 void install(){
  if(!a.getPackageManager().canRequestPackageInstalls()){a.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+a.getPackageName())),SETTINGS);return;}
  Uri u=Uri.parse("content://"+a.getPackageName()+".updates/"+APK);
  Intent intent=new Intent(Intent.ACTION_VIEW).setDataAndType(u,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
  intent.setClipData(ClipData.newRawUri(APK,u));a.startActivity(intent);
 }
}
