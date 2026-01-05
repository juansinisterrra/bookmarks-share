-- Create shared_folders table
CREATE TABLE IF NOT EXISTS public.shared_folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    share_id TEXT UNIQUE NOT NULL DEFAULT substring(md5(random()::text) from 1 for 8),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Create bookmarks table
CREATE TABLE IF NOT EXISTS public.bookmarks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    folder_id UUID NOT NULL REFERENCES public.shared_folders(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    position INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS
ALTER TABLE public.shared_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;

-- Create policies (Allowing public read/write for this simple sharing app)
-- In a real app, you'd want more restriction, but for "share with friends" via ID:
CREATE POLICY "Public Read Folders" ON public.shared_folders FOR SELECT USING (true);
CREATE POLICY "Public Insert Folders" ON public.shared_folders FOR INSERT WITH CHECK (true);

CREATE POLICY "Public Read Bookmarks" ON public.bookmarks FOR SELECT USING (true);
CREATE POLICY "Public Insert Bookmarks" ON public.bookmarks FOR INSERT WITH CHECK (true);
