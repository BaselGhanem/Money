package com.baselghanem.ratibi.cloud;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;
public final class UpdateFiles extends ContentProvider {
 public boolean onCreate(){return true;}
 private File file(Uri u){if(!"/Ratibi.apk".equals(u.getPath())) throw new SecurityException("Unknown file"); return new File(getContext().getCacheDir(),"Ratibi.apk");}
 public String getType(Uri u){file(u);return "application/vnd.android.package-archive";}
 public Cursor query(Uri u,String[] p,String s,String[] a,String o){File f=file(u);String[] c=p==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:p; MatrixCursor out=new MatrixCursor(c);Object[] row=new Object[c.length];for(int i=0;i<c.length;i++) if(OpenableColumns.DISPLAY_NAME.equals(c[i]))row[i]=f.getName();else if(OpenableColumns.SIZE.equals(c[i]))row[i]=f.length();out.addRow(row);return out;}
 public ParcelFileDescriptor openFile(Uri u,String mode)throws FileNotFoundException{if(!"r".equals(mode))throw new SecurityException();return ParcelFileDescriptor.open(file(u),ParcelFileDescriptor.MODE_READ_ONLY);}
 public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
 public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
 public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
}
