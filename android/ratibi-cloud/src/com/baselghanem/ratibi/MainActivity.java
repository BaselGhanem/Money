package com.baselghanem.ratibi.cloud;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.*;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

public final class MainActivity extends Activity {
 private static final String ORIGIN="https://baselghanem.github.io", PREFIX="/Money/salary/", HOME=ORIGIN+PREFIX;
 private static final int PICK=8, SAVE=9;
 private final ExecutorService worker=Executors.newSingleThreadExecutor();
 private WebView web;
 private Updater updater;
 private ValueCallback<Uri[]> filePick;
 private byte[] pendingDownload;
 private boolean updating;
 @Override public void onCreate(Bundle state) {
  super.onCreate(state);
  getWindow().setStatusBarColor(0xff0e1216);getWindow().setNavigationBarColor(0xff0e1216);
  updater=new Updater(this);
  web=new WebView(this);web.setBackgroundColor(0xff0e1216);setContentView(web);
  WebSettings s=web.getSettings();
  s.setCacheMode(WebSettings.LOAD_NO_CACHE);s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);
  s.setAllowFileAccessFromFileURLs(false);s.setAllowUniversalAccessFromFileURLs(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  s.setSupportMultipleWindows(false);s.setJavaScriptCanOpenWindowsAutomatically(false);
  CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){
    if(!request.isForMainFrame())return false;
    Uri u=request.getUrl();
    if(inside(u)){
     if((PREFIX+"__android-update").equals(u.getPath())){check();return true;}
     return false;
    }
    if(request.hasGesture()&&"https".equals(u.getScheme())) {
     Intent i=new Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE);
     try{startActivity(i);}catch(ActivityNotFoundException e){say("ما في متصفح متاح");}
    }
    return true;
   }
   @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r){
    Uri u=r.getUrl();
    if(!inside(u))return null;
    String path=u.getPath().substring(PREFIX.length());
    if(path.isEmpty()) path="index.html";
    if(!path.matches("[a-zA-Z0-9_./-]+")||path.contains(".."))return notFound();
    try {
     String lower=path.toLowerCase(Locale.ROOT);
     boolean isText=lower.endsWith(".html")||lower.endsWith(".css")||lower.endsWith(".js")||lower.endsWith(".txt")||lower.endsWith(".json");
     return new WebResourceResponse(mime(lower), isText?"UTF-8":null,200,"OK",Collections.singletonMap("X-Content-Type-Options","nosniff"),getAssets().open("ratibi/"+path));
    } catch(IOException e){return notFound();}
   }
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params) {
    if(filePick!=null)filePick.onReceiveValue(null);
    filePick=cb;
    try{startActivityForResult(params.createIntent(),PICK);return true;}catch(ActivityNotFoundException e){filePick=null;cb.onReceiveValue(null);return true;}
   }
   @Override public boolean onCreateWindow(WebView v,boolean dialog,boolean gesture,android.os.Message m){return false;}
  });
  web.setDownloadListener((url,ua,disposition,type,size)->{
   if(!url.startsWith("blob:"+ORIGIN+"/")&&!url.startsWith("data:"))return;
   if(dataName(disposition,type)==null)return;
   saveDownload(url,dataName(disposition,type),type);
  });
  if(state==null||web.restoreState(state)==null)web.loadUrl(HOME);
  if(state==null)web.postDelayed(()->{if(!isFinishing()&&!isDestroyed())check(false);},1800);
 }
 private static boolean inside(Uri uri) {
  return uri!=null&&"https".equals(uri.getScheme())&&"baselghanem.github.io".equals(uri.getHost())&&uri.getUserInfo()==null&&(uri.getPort()==-1||uri.getPort()==443)&&uri.getPath()!=null&&uri.getPath().startsWith(PREFIX);
 }
 private static WebResourceResponse notFound(){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
 private static String mime(String p) {
  if(p.endsWith(".html"))return "text/html";if(p.endsWith(".css"))return "text/css";if(p.endsWith(".js"))return "text/javascript";
  if(p.endsWith(".txt"))return "text/plain";if(p.endsWith(".png"))return "image/png";if(p.endsWith(".webp"))return "image/webp";
  if(p.endsWith(".ttf"))return "font/ttf";if(p.endsWith(".json")||p.endsWith(".webmanifest"))return "application/json";return "application/octet-stream";
 }
 private static String dataName(String disposition,String type){
  String name=URLUtil.guessFileName("",disposition,type);
  return name==null||name.isEmpty()?"Ratibi-export":name.replaceAll("[/\\\\]","_");
 }
 private void saveDownload(String url,String file,String type){
  if(pendingDownload!=null || !inside(Uri.parse(web.getUrl()==null?"":web.getUrl())))return;
  WebMessagePort[] ports=web.createWebMessageChannel();
  ports[0].setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
   @Override public void onMessage(WebMessagePort port,WebMessage m){
    port.close();
    try{
     String raw=m.getData();if(raw==null||!raw.startsWith("data:")||raw.length()>22000000)throw new IOException();
     int comma=raw.indexOf(',');if(comma<0||!raw.substring(0,comma).endsWith(";base64"))throw new IOException();
     pendingDownload=Base64.decode(raw.substring(comma+1), Base64.DEFAULT);
     Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type==null||type.isEmpty()?"application/octet-stream":type).putExtra(Intent.EXTRA_TITLE,file);
     startActivityForResult(i,SAVE);
    }catch(Exception e){pendingDownload=null;say("تعذر حفظ الملف");}
   }
  });
  String token=UUID.randomUUID().toString();
  String js="(()=>{const h=(e)=>{if(e.data!=="+JSONObject.quote(token)+")return;window.removeEventListener('message',h);const port=e.ports[0];fetch("+JSONObject.quote(url)+").then(r=>r.blob()).then(b=>{if(b.size>16000000)throw Error();const f=new FileReader();f.onload=()=>port.postMessage(f.result);f.onerror=()=>port.postMessage('');f.readAsDataURL(b)}).catch(()=>port.postMessage(''))};window.addEventListener('message',h);return true;})()";
  web.evaluateJavascript(js,r->{if("true".equals(r))web.postWebMessage(new WebMessage(token,new WebMessagePort[]{ports[1]}),Uri.parse(ORIGIN));else ports[0].close();});
 }
 private void check(){check(true);}
 private void check(boolean manual){
  if(updating)return;updating=true;if(manual)say("عم بفحص اذا في تحديث");
  worker.execute(()->{try{
    Updater.Release r=updater.check();
    boolean newer=r.code>updater.installed();
    runOnUiThread(()->{updating=false;if(isFinishing()||isDestroyed())return;if(!newer){if(manual)say("انت على اخر اصدار");return;}
     new AlertDialog.Builder(this).setTitle("راتبي "+r.version).setMessage(r.notes).setNegativeButton("لاحقا",null).setPositiveButton("تنزيل",(d,w)->install(r)).show();});
   }catch(Exception e){runOnUiThread(()->{updating=false;if(manual)say("تعذر فحص التحديث. جرب مرة ثانية.");});}});
 }
 private void install(Updater.Release r){
  if(updating)return;updating=true;
  worker.execute(()->{try{updater.download(r);runOnUiThread(()->{updating=false;try{updater.install();}catch(Exception e){say("تعذر فتح التثبيت");}});}catch(Exception e){runOnUiThread(()->{updating=false;say("تعذر تنزيل التحديث والتحقق منه");});}});
 }
 private void say(String message){if(!isFinishing())Toast.makeText(this,message,Toast.LENGTH_LONG).show();}
 @Override protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);web.saveState(b);}
 @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
 @Override protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(request==PICK&&filePick!=null){filePick.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result,data));filePick=null;}
  if(request==SAVE){final byte[] copy=pendingDownload;pendingDownload=null;if(result==RESULT_OK&&data!=null&&data.getData()!=null&&copy!=null)worker.execute(()->{try(OutputStream out=getContentResolver().openOutputStream(data.getData())){if(out==null)throw new IOException();out.write(copy);runOnUiThread(()->say("تم حفظ الملف"));}catch(IOException e){runOnUiThread(()->say("تعذر حفظ الملف"));}});}
  if(request==Updater.SETTINGS&&getPackageManager().canRequestPackageInstalls()){try{updater.install();}catch(Exception e){say("تعذر فتح التثبيت");}}
 }
 @Override protected void onDestroy(){worker.shutdown();if(web!=null)web.destroy();super.onDestroy();}
}
