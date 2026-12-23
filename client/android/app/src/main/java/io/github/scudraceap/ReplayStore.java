package io.github.scudraceap;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.webkit.JavaScriptReplyProxy;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** A single, user-granted SAF directory. No storage permission or raw paths. */
final class ReplayStore {
    private static final int CHOOSE = 7403, EXPORT = 7404;
    private static final int LIMIT = 8 * 1024 * 1024;
    private static final int GRANTS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final String MIME = "application/octet-stream";
    private final Activity activity;
    private final ContentResolver resolver;
    private final SharedPreferences prefs;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Map<String, Uri> files = new HashMap<>();
    private Request picker;
    private boolean closed;

    ReplayStore(Activity owner) {
        activity = owner;
        resolver = owner.getContentResolver();
        prefs = owner.getSharedPreferences("replays", Activity.MODE_PRIVATE);
    }

    private final class Request {
        final int id;
        final String op, name, data;
        final JavaScriptReplyProxy reply;

        Request(JSONObject json, JavaScriptReplyProxy proxy) throws Exception {
            id = json.getInt("id");
            op = json.getString("op");
            name = json.optString("name");
            data = json.optString("data");
            reply = proxy;
        }

        void finish(Object result, String error) {
            activity.runOnUiThread(() -> {
                if (closed) return;
                try {
                    reply.postMessage(new JSONObject().put("id",id).put("value",result).put("error",error).toString());
                } catch (Exception ignored) { /* WebView navigated away. */ }
            });
        }
    }

    void handle(String message, JavaScriptReplyProxy reply) {
        if (closed || message == null || message.length() > LIMIT + 65536) return;
        Request r;
        try { r = new Request(new JSONObject(message), reply); }
        catch (Exception ignored) { return; }
        boolean choosing = r.op.equals("choose");
        if (!choosing && !r.op.equals("export")) {
            io.execute(() -> {
                try { r.finish(execute(r), null); }
                catch (Exception e) { r.finish(null, "Replay folder unavailable. Choose a writable folder."); }
            });
            return;
        }
        if (picker != null) { r.finish(null, "Another picker is open."); return; }
        try {
            Intent intent;
            if (choosing) {
                intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                    .addFlags(GRANTS | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
            } else {
                validate(r.name,r.data);
                intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(MIME).putExtra(Intent.EXTRA_TITLE,r.name);
            }
            picker = r;
            activity.startActivityForResult(intent, choosing ? CHOOSE : EXPORT);
        } catch (Exception e) {
            picker = null;
            r.finish(null, "Could not open the system picker.");
        }
    }

    boolean result(int code, int status, Intent data) {
        if (code != CHOOSE && code != EXPORT) return false;
        Request r = picker;
        picker = null;
        if (r == null) return true;
        Uri uri = data == null ? null : data.getData();
        if (status != Activity.RESULT_OK || uri == null) { r.finish(false,null); return true; }
        io.execute(() -> {
            try {
                if (code == EXPORT) write(uri,r.data);
                else {
                    if ((data.getFlags() & GRANTS) != GRANTS) throw new IOException();
                    resolver.takePersistableUriPermission(uri,GRANTS);
                    Uri old = tree();
                    prefs.edit().putString("tree",uri.toString()).apply();
                    files.clear();
                    if (old != null && !old.equals(uri)) {
                        try { resolver.releasePersistableUriPermission(old,GRANTS); }
                        catch (SecurityException ignored) { /* Already revoked. */ }
                    }
                }
                r.finish(true,null);
            } catch (Exception e) { r.finish(null,"Could not access the selected location."); }
        });
        return true;
    }

    private Uri tree() {
        String saved = prefs.getString("tree",null);
        return saved == null ? null : Uri.parse(saved);
    }

    private void scan(Uri tree) throws IOException {
        files.clear();
        if (tree == null) return;
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree,DocumentsContract.getTreeDocumentId(tree));
        String[] projection = {DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE};
        try (Cursor rows = resolver.query(children,projection,null,null,null)) {
            if (rows == null) throw new IOException();
            while (rows.moveToNext()) {
                String name = rows.getString(1);
                if (name == null || !name.matches("(?i)[^/\\\\]{1,240}\\.srr") ||
                    DocumentsContract.Document.MIME_TYPE_DIR.equals(rows.getString(2))) continue;
                files.put(name,DocumentsContract.buildDocumentUriUsingTree(tree,rows.getString(0)));
            }
        }
    }

    private static void validate(String name, String data) throws IOException {
        if (!name.matches("(?:SRR-[a-f0-9]{32}|[A-Za-z][\\p{L}\\p{M}\\p{N} ()_-]{1,220} - [a-f0-9]{12})\\.srr") || !data.startsWith("SRR1\n") ||
            data.getBytes(StandardCharsets.UTF_8).length > LIMIT) throw new IOException();
    }

    private Object execute(Request r) throws Exception {
        Uri folder = tree();
        if (r.op.equals("list")) {
            scan(folder);
            return new JSONObject().put("files",new JSONArray(files.keySet()))
                .put("folder",folder == null ? "" : DocumentsContract.getTreeDocumentId(folder));
        }
        if (folder == null) throw new IOException();
        if (r.op.equals("write")) {
            validate(r.name,r.data);
            scan(folder);
            if (files.containsKey(r.name)) throw new IOException();
            Uri parent = DocumentsContract.buildDocumentUriUsingTree(folder,DocumentsContract.getTreeDocumentId(folder));
            Uri target = DocumentsContract.createDocument(resolver,parent,MIME,r.name);
            if (target == null) throw new IOException();
            try { write(target,r.data); }
            catch (Exception e) { DocumentsContract.deleteDocument(resolver,target); throw e; }
            files.put(r.name,target);
            return true;
        }
        if (!files.containsKey(r.name)) scan(folder);
        Uri target = files.get(r.name);
        if (target == null) throw new IOException();
        if (r.op.equals("read")) return read(target);
        if (r.op.equals("rename")) {
            String text = read(target);
            validate(r.data,text);
            if (text.length() < 70 || !r.name.equals("SRR-" + text.substring(5,37) + ".srr") ||
                    !r.data.endsWith(" - " + text.substring(5,17) + ".srr")) throw new IOException();
            scan(folder);
            if (files.containsKey(r.data)) throw new IOException();
            Uri renamed = DocumentsContract.renameDocument(resolver,target,r.data);
            if (renamed == null) throw new IOException();
            files.remove(r.name);
            files.put(r.data,renamed);
            return true;
        }
        if (r.op.equals("delete") && read(target).startsWith("SRR1\n") &&
                DocumentsContract.deleteDocument(resolver,target)) {
            files.remove(r.name);
            return true;
        }
        throw new IOException();
    }

    private String read(Uri target) throws IOException {
        try (InputStream in = resolver.openInputStream(target)) {
            if (in == null) throw new IOException();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int n;
            while ((n = in.read(buffer)) != -1) {
                if (out.size() + n > LIMIT) throw new IOException();
                out.write(buffer,0,n);
            }
            return out.toString("UTF-8");
        }
    }

    private void write(Uri target, String text) throws IOException {
        try (OutputStream out = resolver.openOutputStream(target,"wt")) {
            if (out == null) throw new IOException();
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
    }

    void close() {
        closed = true;
        picker = null;
        io.shutdown();
    }
}
