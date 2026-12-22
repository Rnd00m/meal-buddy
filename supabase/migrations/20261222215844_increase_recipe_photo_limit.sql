-- Match the client and server WebP budget without changing existing files or access rules.
update storage.buckets
set file_size_limit = 300 * 1024
where id = 'meal-photos';
