/**
 * Multer storage that sends one uploaded photo to Cloudinary.
 *
 * Replaces the abandoned multer-storage-cloudinary package, which only works
 * with the vulnerable Cloudinary 1.x. Same result on the file object:
 * path = https URL, filename = Cloudinary public id, size = bytes.
 *
 * The photo is collected first (multer caps it at 5 MB) and only sent when it
 * arrived complete. The public id is fixed per user, so streaming a file that
 * then hit the size limit replaced and deleted the user's current photo.
 */
function cloudinaryStorage({ cloudinary, params }) {
    return {
        _handleFile(req, file, cb) {
            let settled = false;
            const done = (err, info) => { if (!settled) { settled = true; cb(err, info); } };
            const chunks = [];
            file.stream.on('data', c => chunks.push(c));
            file.stream.on('error', done);
            file.stream.on('end', () => {
                if (file.stream.truncated) return done(new Error('File too large'));
                cloudinary.uploader.upload_stream(params(req, file), (err, r) => {
                    if (err) return done(err instanceof Error ? err : new Error(err.message || 'Photo upload failed'));
                    done(null, { path: r.secure_url, filename: r.public_id, size: r.bytes });
                }).end(Buffer.concat(chunks));
            });
        },
        _removeFile(req, file, cb) {
            // Nothing reached Cloudinary: there is nothing of ours to delete.
            if (!file.filename) return cb(null);
            cloudinary.uploader.destroy(file.filename, { invalidate: true }, err => cb(err || null));
        }
    };
}

module.exports = { cloudinaryStorage };
