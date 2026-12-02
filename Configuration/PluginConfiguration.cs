using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.UserRatings.Configuration
{
    public class PluginConfiguration : BasePluginConfiguration
    {
        // No settings at the moment. (Unknown elements in an existing configuration
        // file, e.g. the former RecentlyRatedItemsCount, are ignored when it is loaded.)
    }
}

