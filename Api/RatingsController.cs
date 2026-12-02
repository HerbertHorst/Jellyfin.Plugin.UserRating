using System;
using System.Linq;
using System.Net.Mime;
using System.Security.Claims;
using Jellyfin.Plugin.UserRatings.Data;
using Jellyfin.Plugin.UserRatings.Models;
using MediaBrowser.Common.Api;
using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.UserRatings.Api
{
    /// <summary>
    /// Ratings API. All endpoints require a logged in Jellyfin user; the acting
    /// user is always taken from the access token, never from the request.
    /// </summary>
    [ApiController]
    [Authorize]
    [Route("api/UserRatings")]
    [Produces(MediaTypeNames.Application.Json)]
    public class RatingsController : ControllerBase
    {
        // Claim Jellyfin puts the authenticated user's id in (Jellyfin.Api InternalClaimTypes.UserId)
        private const string UserIdClaimType = "Jellyfin-UserId";
        private const int MaxNoteLength = 1000;

        private readonly RatingRepository _repository;
        private readonly UserColorStore _userColors;
        private readonly IUserManager _userManager;
        private readonly ILogger<RatingsController> _logger;

        public RatingsController(RatingRepository repository, UserColorStore userColors, IUserManager userManager, ILogger<RatingsController> logger)
        {
            _repository = repository;
            _userColors = userColors;
            _userManager = userManager;
            _logger = logger;
        }

        private Guid CurrentUserId
        {
            get
            {
                var value = User.FindFirstValue(UserIdClaimType);
                return Guid.TryParse(value, out var id) ? id : Guid.Empty;
            }
        }

        /// <summary>Rate an item as the current user. userId/userName query parameters are ignored (kept for old clients).</summary>
        [HttpPost("Rate")]
        public ActionResult RateItem([FromQuery] Guid itemId, [FromQuery] int rating, [FromQuery] string? note)
        {
            var userId = CurrentUserId;
            if (userId == Guid.Empty)
            {
                return Unauthorized(new { success = false, message = "Not logged in" });
            }

            if (itemId == Guid.Empty)
            {
                return BadRequest(new { success = false, message = "itemId is required" });
            }

            if (rating < 1 || rating > 5)
            {
                return BadRequest(new { success = false, message = "Rating must be between 1 and 5" });
            }

            if (note != null && note.Length > MaxNoteLength)
            {
                return BadRequest(new { success = false, message = $"Note must be at most {MaxNoteLength} characters" });
            }

            try
            {
                var userRating = new UserRating
                {
                    ItemId = itemId,
                    UserId = userId,
                    Rating = rating,
                    Note = string.IsNullOrWhiteSpace(note) ? null : note,
                    Timestamp = DateTime.UtcNow,
                    UserName = _userManager.GetUserById(userId)?.Username ?? "Unknown"
                };

                _repository.SaveRating(userRating);
                return Ok(new { success = true, message = "Rating saved successfully" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "[UserRatings] Saving rating failed");
                return StatusCode(StatusCodes.Status500InternalServerError, new { success = false, message = "Saving rating failed" });
            }
        }

        [HttpGet("Item/{itemId}")]
        public ActionResult GetItemRatings(Guid itemId)
        {
            var ratings = _repository.GetRatingsForItem(itemId);
            var stats = _repository.GetStatsForItem(itemId);

            return Ok(new
            {
                success = true,
                ratings = ratings.Select(r => new
                {
                    userId = r.UserId,
                    userName = r.UserName,
                    rating = r.Rating,
                    note = r.Note,
                    timestamp = r.Timestamp
                }),
                averageRating = stats.AverageRating,
                totalRatings = stats.TotalRatings
            });
        }

        [HttpGet("User/{userId}")]
        public ActionResult GetUserRatings(Guid userId)
        {
            var ratings = _repository.GetRatingsForUser(userId);

            return Ok(new
            {
                success = true,
                ratings = ratings.Select(r => new
                {
                    itemId = r.ItemId,
                    rating = r.Rating,
                    note = r.Note,
                    timestamp = r.Timestamp
                })
            });
        }

        /// <summary>Delete the current user's rating for an item.</summary>
        [HttpDelete("Rating")]
        public ActionResult DeleteRating([FromQuery] Guid itemId)
        {
            var userId = CurrentUserId;
            if (userId == Guid.Empty)
            {
                return Unauthorized(new { success = false, message = "Not logged in" });
            }

            try
            {
                _repository.DeleteRating(itemId, userId);
                return Ok(new { success = true, message = "Rating deleted successfully" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "[UserRatings] Deleting rating failed");
                return StatusCode(StatusCodes.Status500InternalServerError, new { success = false, message = "Deleting rating failed" });
            }
        }

        /// <summary>The current user's rating for an item.</summary>
        [HttpGet("MyRating/{itemId}")]
        public ActionResult GetMyRating(Guid itemId)
        {
            var rating = _repository.GetRating(itemId, CurrentUserId);

            if (rating == null)
            {
                return Ok(new { success = true, rating = (int?)null });
            }

            return Ok(new
            {
                success = true,
                rating = rating.Rating,
                note = rating.Note,
                timestamp = rating.Timestamp
            });
        }

        /// <summary>Delete every rating. Administrators only.</summary>
        [HttpDelete("DeleteAll")]
        [Authorize(Policy = Policies.RequiresElevation)]
        public ActionResult DeleteAllRatings()
        {
            try
            {
                _repository.DeleteAllRatings();
                return Ok(new { success = true, message = "All ratings have been deleted successfully" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "[UserRatings] Deleting all ratings failed");
                return StatusCode(StatusCodes.Status500InternalServerError, new { success = false, message = "Deleting ratings failed" });
            }
        }

        [HttpGet("AllRatedItems")]
        public ActionResult GetAllRatedItems()
        {
            var ratedItems = _repository.GetAllRatedItems();

            return Ok(new
            {
                success = true,
                items = ratedItems.Select(item => new
                {
                    itemId = item.ItemId,
                    averageRating = item.AverageRating,
                    totalRatings = item.TotalRatings,
                    lastRated = item.LastRated,
                    // Who rated what, for the hover view on the overview cards
                    ratings = item.Ratings.Select(r => new
                    {
                        userId = r.UserId,
                        userName = r.UserName,
                        rating = r.Rating,
                        color = _userColors.GetColor(r.UserId)
                    })
                })
            });
        }

        /// <summary>
        /// Plugin settings needed by the web UI. The regular plugin configuration
        /// endpoint is admin-only, so normal users could not read them.
        /// </summary>
        [HttpGet("Config")]
        public ActionResult GetClientConfig()
        {
            return Ok(new
            {
                recentlyRatedItemsCount = Plugin.Instance?.Configuration.RecentlyRatedItemsCount ?? 10
            });
        }
    }
}
