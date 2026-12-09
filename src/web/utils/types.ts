export type CompressionOptions = {
    targetSize: number;
    quality: number;
    maxWidth: number;
    maxHeight: number;
    maxUncompressedSize: number;
    /** Output MIME type. Defaults to 'image/jpeg'; 'image/png' keeps transparency. */
    type?: string;
};

export type XFormFieldOptions = {
    domain?: string;
    fixed_username?: string;
    new_password?: boolean;
};

/** Where an anchored popover goes, relative to its anchor. */
export type AnchoredPlacement = 'bottom-start' | 'bottom-end' | 'left-start' | 'right';
