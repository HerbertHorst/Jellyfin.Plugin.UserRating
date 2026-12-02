using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.Loader;
using System.Threading;
using System.Threading.Tasks;
using MediaBrowser.Common.Configuration;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.UserRatings.Web
{
    /// <summary>
    /// Makes sure the ratings.js script is loaded by the Jellyfin web client.
    ///
    /// Preferred: the "File Transformation" plugin (if installed) patches index.html
    /// in memory while it is served. This works in Docker / read-only installations
    /// and survives Jellyfin updates.
    ///
    /// Fallback: write the script tag directly into jellyfin-web/index.html
    /// (requires write access for the Jellyfin user).
    /// </summary>
    public class ScriptInjectionService : IHostedService
    {
        private static readonly Guid TransformationId = Guid.Parse("4f0d7c2e-9b1a-4c55-8e3d-1a2b3c4d5e6f");

        private readonly IApplicationPaths _applicationPaths;
        private readonly ILogger<ScriptInjectionService> _logger;

        public ScriptInjectionService(IApplicationPaths applicationPaths, ILogger<ScriptInjectionService> logger)
        {
            _applicationPaths = applicationPaths;
            _logger = logger;
        }

        public Task StartAsync(CancellationToken cancellationToken)
        {
            if (TryRegisterFileTransformation())
            {
                _logger.LogInformation("[UserRatings] Script is injected via the File Transformation plugin");
                // Remove a tag written into the file by older versions (best effort).
                // The transformation strips it from the served page anyway.
                TryPatchIndexFile(remove: true, quiet: true);
            }
            else
            {
                _logger.LogInformation("[UserRatings] File Transformation plugin not found, patching index.html directly");
                TryPatchIndexFile(remove: false, quiet: false);
            }

            return Task.CompletedTask;
        }

        public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

        private bool TryRegisterFileTransformation()
        {
            try
            {
                var ftAssembly = AssemblyLoadContext.All
                    .SelectMany(x => x.Assemblies)
                    .FirstOrDefault(x => x.FullName?.Contains(".FileTransformation", StringComparison.Ordinal) ?? false);

                var registerMethod = ftAssembly?
                    .GetType("Jellyfin.Plugin.FileTransformation.PluginInterface")?
                    .GetMethod("RegisterTransformation", BindingFlags.Public | BindingFlags.Static);

                if (registerMethod == null)
                {
                    return false;
                }

                // RegisterTransformation expects a Newtonsoft JObject. Create it via the
                // Newtonsoft assembly the File Transformation plugin uses, so we do not
                // need our own (possibly mismatching) Newtonsoft reference.
                var jObjectType = registerMethod.GetParameters()[0].ParameterType;
                var parseMethod = jObjectType.GetMethod("Parse", BindingFlags.Public | BindingFlags.Static, new[] { typeof(string) });
                if (parseMethod == null)
                {
                    _logger.LogWarning("[UserRatings] Unexpected File Transformation API, falling back to index.html patching");
                    return false;
                }

                var json = System.Text.Json.JsonSerializer.Serialize(new
                {
                    id = TransformationId.ToString(),
                    fileNamePattern = "index.html",
                    callbackAssembly = typeof(FileTransformationCallback).Assembly.FullName,
                    callbackClass = typeof(FileTransformationCallback).FullName,
                    callbackMethod = nameof(FileTransformationCallback.IndexHtml)
                });

                var payload = parseMethod.Invoke(null, new object[] { json });
                registerMethod.Invoke(null, new[] { payload });
                return true;
            }
            catch (Exception e)
            {
                _logger.LogWarning(e, "[UserRatings] Registering with the File Transformation plugin failed");
                return false;
            }
        }

        private void TryPatchIndexFile(bool remove, bool quiet)
        {
            if (string.IsNullOrWhiteSpace(_applicationPaths.WebPath))
            {
                if (!quiet)
                {
                    _logger.LogWarning("[UserRatings] Web path is not set (is the web client disabled?), ratings UI will not be loaded");
                }

                return;
            }

            var indexFile = Path.Combine(_applicationPaths.WebPath, "index.html");
            if (!File.Exists(indexFile))
            {
                if (!quiet)
                {
                    _logger.LogWarning("[UserRatings] {IndexFile} not found, ratings UI will not be loaded", indexFile);
                }

                return;
            }

            try
            {
                var contents = File.ReadAllText(indexFile);
                var updated = remove ? ScriptInjection.RemoveScript(contents) : ScriptInjection.InjectScript(contents);

                if (updated == contents)
                {
                    if (!quiet)
                    {
                        _logger.LogInformation("[UserRatings] Script already present in {IndexFile}", indexFile);
                    }

                    return;
                }

                File.WriteAllText(indexFile, updated);
                _logger.LogInformation("[UserRatings] {Action} script in {IndexFile}", remove ? "Removed" : "Injected", indexFile);
            }
            catch (Exception e) when (e is UnauthorizedAccessException || e is IOException)
            {
                if (quiet)
                {
                    return;
                }

                _logger.LogError(
                    "[UserRatings] Cannot write {IndexFile} ({Message}). The ratings UI will NOT appear. "
                    + "Install the 'File Transformation' plugin (repository: https://www.iamparadox.dev/jellyfin/plugins/manifest.json) "
                    + "and restart Jellyfin, or give the Jellyfin user write access to this file.",
                    indexFile,
                    e.Message);
            }
        }
    }
}
