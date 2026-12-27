"use client";

/**
 * Deleting a photo is permanent and removes the file from storage, so it asks
 * first. The confirm() is the only reason this needs to be a client
 * component; without JavaScript the form still posts and the server still
 * deletes, which is the correct fallback for a deliberate button press.
 */
export default function DeleteMediaButton({ mediaId }: { mediaId: string }) {
  return (
    <form
      method="post"
      action="/api/media/manage"
      onSubmit={(e) => {
        if (
          !confirm(
            "Delete this permanently? It will be removed from your house profile and cannot be recovered.",
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="action" value="delete" />
      <input type="hidden" name="media_id" value={mediaId} />
      <button className="btn btn-danger" type="submit">
        Delete
      </button>
    </form>
  );
}
