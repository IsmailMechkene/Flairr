export interface ItemPanelInfo {
    // general info
    id: string;
    title: string;
    imageUrl: string;

    // for subtitle
    withSubtitle: boolean;
    subtitle?: string;
    subtitleOnSameLevel?: boolean;

    // For icons that accompany the title
    withIcon: boolean;
    iconUrl?: string;
    /** Name of an f-icon shown as a badge on the image (preferred over iconUrl). */
    iconName?: string;

    // For a button that accompanies the panel
    withButton: boolean;
    buttonText?: string;
    buttonAction?: () => void | Promise<void>;

    /** Router link for the row itself (profile, space, post...). */
    link?: any[] | string;
    /** Spaces get rounded-square images, people get circles. */
    square?: boolean;
}
