using System;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.UserRatings.Web
{
    /// <summary>
    /// Adds/removes the ratings.js script tag to/from the jellyfin-web index.html.
    /// </summary>
    public static class ScriptInjection
    {
        // Relative URL: index.html is served from ".../web/", so this resolves to
        // ".../web/ConfigurationPage?name=ratings.js" and also works when Jellyfin
        // runs behind a reverse proxy with a base URL (e.g. "/jellyfin").
        //
        // The plugin version is appended ("&amp;v=2.1.0.0" in the HTML) so that browsers and apps fetch
        // the new script after a plugin update instead of reusing a cached copy.
        public static readonly string ScriptElement =
            "<script plugin=\"UserRatings\" defer src=\"ConfigurationPage?name=ratings.js&amp;v="
            + (typeof(ScriptInjection).Assembly.GetName().Version?.ToString() ?? "0")
            + "\"></script>";

        private static readonly Regex ExistingScriptRegex = new Regex(
            "<script plugin=\"UserRatings\".*?</script>",
            RegexOptions.Singleline | RegexOptions.Compiled);

        public static string RemoveScript(string html) => ExistingScriptRegex.Replace(html, string.Empty);

        /// <summary>
        /// Returns the html with exactly one (current) ratings script tag before &lt;/body&gt;.
        /// If no &lt;/body&gt; is found, the html is returned without any ratings script.
        /// </summary>
        public static string InjectScript(string html)
        {
            var cleaned = RemoveScript(html);
            var bodyClosing = cleaned.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
            return bodyClosing == -1 ? cleaned : cleaned.Insert(bodyClosing, ScriptElement);
        }
    }

    /// <summary>
    /// Payload the File Transformation plugin passes to <see cref="FileTransformationCallback.IndexHtml"/>.
    /// </summary>
    public class PatchRequestPayload
    {
        public string? Contents { get; set; }
    }

    /// <summary>
    /// Invoked via reflection by the File Transformation plugin whenever index.html is served.
    /// </summary>
    public static class FileTransformationCallback
    {
        public static string IndexHtml(PatchRequestPayload payload)
        {
            return ScriptInjection.InjectScript(payload.Contents ?? string.Empty);
        }
    }
}
